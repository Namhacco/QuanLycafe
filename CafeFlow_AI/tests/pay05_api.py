#!/usr/bin/env python3
"""PAY-05 integration regression; loopback-only, dedicated freshly seeded QA database."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from datetime import datetime, timezone
from hashlib import sha256
from http.cookiejar import CookieJar
from pathlib import Path
from threading import Barrier
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, HTTPCookieProcessor, ProxyHandler, build_opener
import getpass
import json
import os
import uuid


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", required=True, help="Loopback PHP API endpoint ending in /api.php")
    p.add_argument("--utc-day", required=True, help="DB CURDATE for the fresh test DB (YYYY-MM-DD)")
    p.add_argument("--json", type=Path, help="Write a redacted execution summary")
    p.add_argument("--confirm-disposable-seed", action="store_true", required=True)
    args = p.parse_args()
    u = urlsplit(args.url)
    if u.scheme != "http" or u.hostname not in ("127.0.0.1", "::1") or u.username or u.password or u.query or u.fragment or not u.path.endswith("/api.php"):
        p.error("Use the disposable loopback HTTP app, not an external server")
    password = os.getenv("CAFEFLOW_QA_PASSWORD") or getpass.getpass("Disposable QA password: ")
    records = []

    class Client:
        def __init__(self, user):
            self.open = build_opener(ProxyHandler({}), HTTPCookieProcessor(CookieJar())).open
            self.csrf = ""
            status, res = self.req("login", {"username": user, "password": password})
            check(status == 200 and res.get("user", {}).get("username") == user, "Dedicated QA account not available")
            self.csrf = res["csrf"]

        def req(self, action, payload=None):
            headers = {"Accept": "application/json", "X-CSRF-Token": self.csrf}
            data = None
            if payload is not None:
                headers["Content-Type"] = "application/json"
                data = json.dumps(payload, ensure_ascii=False).encode()
            q = Request(args.url + "?action=" + action, data, headers)
            try:
                with self.open(q, timeout=10) as res:
                    return res.status, json.load(res)
            except HTTPError as e:
                try:
                    return e.code, json.load(e)
                except (ValueError, UnicodeError):
                    return e.code, {}

    def case(name, f):
        try:
            f()
            records.append({"id": name, "outcome": "PASS"})
            print("PASS", name)
        except Exception as e:
            records.append({"id": name, "outcome": "FAIL", "observed": str(e)})
            print("FAIL", name, str(e))

    def check(test, msg):
        if not test:
            raise AssertionError(msg)

    def status(actual, expected):
        check(actual[0] == expected, f"expected HTTP {expected}, got {actual[0]}")
        return actual[1]

    def reqid():
        return str(uuid.uuid4())

    def checkout(actor, data, expected=201):
        return status(actor.req("checkout", data), expected)

    admin = Client("pay05_qa_admin")
    admin2 = Client("pay05_qa_admin")
    manager = Client("pay05_qa_manager")
    cashier = Client("pay05_qa_cashier")
    menu = status(admin.req("menu"), 200)["items"]
    items = {r["name"]: int(r["id"]) for r in menu}
    coffee = items["Cà phê sữa"]
    other = items["Bạc xỉu"]

    def snapshot():
        overview = status(admin.req("overview"), 200)["stats"]
        report = status(admin.req("reports&from=" + args.utc_day + "&to=" + args.utc_day), 200)["items"]
        stock = status(admin.req("ingredients"), 200)["items"]
        orders = status(admin.req("orders"), 200)["items"]
        moves = status(admin.req("movements"), 200)["items"]
        return {
            "orders": len(orders), "movements": len(moves),
            "coffee": next(Decimal(str(x["stock_qty"])) for x in stock if x["name"] == "Cà phê hạt"),
            "milk": next(Decimal(str(x["stock_qty"])) for x in stock if x["name"] == "Sữa đặc"),
            "real": (int(overview["orders"]), Decimal(str(overview["revenue"])), Decimal(str(overview["gross_profit_today"]))),
            "top": overview["top_items"], "report": report,
        }

    initial = snapshot()
    check(initial["orders"] == 0 and initial["movements"] == 0 and initial["coffee"] == 10000 and initial["milk"] == 7000, "Not a fresh dedicated demo seed; checkout aborted.")
    cash = {"request_id": reqid(), "payment_method": "cash", "cart": [{"id": coffee, "qty": 2}]}
    reg = {}
    case("PAY05-01 missing key rejected without writes", lambda: (checkout(admin, {k: v for k, v in cash.items() if k != "request_id"}, 422), check(snapshot() == initial, "missing key wrote data")))
    for label, key in (("15 chars", "X"*15), ("65 chars", "X"*65), ("bad alphabet", "X"*17+"!")):
        case("PAY05-02 invalid key: " + label, lambda key=key: (checkout(admin, dict(cash, request_id=key), 422), check(snapshot() == initial, "invalid key wrote data")))

    def cash_once():
        order = checkout(cashier, cash)["order"]
        check(Decimal(str(order["total"])) == 58000, "server cash total not 58000")
        reg["cash_id"] = int(order["id"])
        a = snapshot()
        check((a["orders"], a["movements"], a["coffee"], a["milk"], a["real"][:2]) == (1, 2, 9960, 6930, (1, Decimal(58000))), "cash effects not atomic and equal to 2 coffees")
    case("PAY05-03 cash order writes one invoice and real stock movement", cash_once)

    def retry_equivalent():
        before = snapshot()
        order = checkout(cashier, dict(cash, cart=[{"id":coffee,"qty":1},{"id":coffee,"qty":1}]))["order"]
        check(int(order["id"]) == reg["cash_id"] and snapshot() == before, "canonical retry changed the invoice, movements, or KPI")
    case("PAY05-04 retry after committed invoice returns original 201", retry_equivalent)
    case("PAY05-05 changed payload conflicts without writes", lambda: (checkout(cashier, dict(cash, cart=[{"id": coffee, "qty": 1}]), 409), check(snapshot()["orders"] == 1, "conflicting checkout wrote order")))

    def concurrent_clients(data1, data2, c1, c2):
        barrier = Barrier(2)
        def req(client, data):
            barrier.wait(5)
            return client.req("checkout", data)
        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(req, c1, data1)
            second = pool.submit(req, c2, data2)
            return first.result(), second.result()

    def retry_concurrent():
        before = snapshot()
        a = dict(cash, request_id=reqid(), cart=[{"id":other,"qty":1},{"id":coffee,"qty":1}])
        b = dict(a, cart=list(reversed(a["cart"])))
        x,y = concurrent_clients(a,b,admin,admin2)
        ix,iy = status(x,201)["order"]["id"],status(y,201)["order"]["id"]
        after = snapshot()
        check(ix == iy and after["orders"]-before["orders"] == 1 and after["movements"]-before["movements"] == 3 and before["coffee"]-after["coffee"]==30, "independent concurrent sessions recorded duplicate effects")
    case("PAY05-06 two sessions simultaneous same actor/key, reversed cart", retry_concurrent)

    transfer = dict(cash, payment_method="transfer", request_id=reqid(), transfer_reference=" qa-ref-123 ", transfer_amount="58000.00")
    for name, who, data, expected in (
        ("cashier forbidden", cashier, transfer, 403),
        ("missing reference", manager, dict(transfer, transfer_reference=""), 422),
        ("short reference", manager, dict(transfer, transfer_reference="ab"), 422),
        ("wrong amount", manager, dict(transfer, transfer_amount="58000.01"), 422),
        ("decimal exponent disallowed", manager, dict(transfer, transfer_amount="5.8e4"), 422),
        ("numeric instead of decimal string", manager, dict(transfer, transfer_amount=58000), 422),
    ):
        def denied(who=who, data=data, expected=expected):
            before = snapshot()
            checkout(who, data, expected)
            check(before == snapshot(), "rejected transfer wrote data")
        case("PAY05-07 transfer: " + name, denied)

    def transfer_once():
        before = snapshot()
        order = checkout(manager, transfer)["order"]
        invoice = status(manager.req("order&id=" + str(order["id"])), 200)["item"]
        check(order["payment_method"] == "transfer" and int(invoice["transfer_reconciled"]) == 1, "reconciliation indicator absent on verified invoice")
        reg["transfer_id"] = order["id"]
        after = snapshot()
        check(after["orders"]-before["orders"] == 1 and after["movements"]-before["movements"] == 2 and after["real"][1]-before["real"][1]==58000, "verified transfer effects incorrect")
    case("PAY05-08 manager records matching bank transfer with canonical reference", transfer_once)

    def transfer_retry():
        before = snapshot()
        order = checkout(manager, dict(transfer, transfer_reference="QA-REF-123", transfer_amount="58000"))["order"]
        check(order["id"] == reg["transfer_id"] and before == snapshot(), "transfer canonical retry did not return previous invoice")
    case("PAY05-09 transfer retry normalizes reference and amount", transfer_retry)

    def reject_duplicate_reference():
        before = snapshot()
        checkout(admin, dict(transfer, request_id=reqid(), transfer_reference="Qa-ReF-123"), 409)
        check(snapshot() == before, "duplicate bank reference wrote data")
    case("PAY05-10 duplicate bank reference rejected atomically across actors", reject_duplicate_reference)

    def bank_conflict_simultaneous():
        before = snapshot()
        a = dict(transfer, transfer_reference="qa-race-789", request_id=reqid())
        b = dict(a, transfer_reference=" QA-RACE-789 ", request_id=reqid())
        x,y = concurrent_clients(a,b,admin,manager)
        check(sorted([x[0],y[0]]) == [201,409], f"expected HTTP statuses 201/409, got {x[0]}/{y[0]}")
        after = snapshot()
        check(after["orders"]-before["orders"] == 1 and after["movements"]-before["movements"] == 2, "same bank reference applied twice")
    case("PAY05-11 concurrent distinct invoices cannot reuse banking reference", bank_conflict_simultaneous)

    def sandbox():
        before = snapshot()
        ask = {"message": "Doanh thu hôm nay?"}
        pre_answer = status(admin.req("assistant", ask), 200)["reply"]
        data = dict(cash, payment_method="sandbox", request_id=reqid())
        order = checkout(cashier, data)["order"]
        again = checkout(cashier, data)["order"]
        after = snapshot()
        check(order["payment_method"]=="sandbox" and again["id"]==order["id"] and after["orders"]-before["orders"]==1, "sandbox invoice missing or duplicate")
        check(all(after[k]==before[k] for k in ("movements","coffee","milk","real","top","report")), "sandbox affected genuine stock, revenue, gross profit, top items, or report")
        check(status(admin.req("assistant",ask),200)["reply"] == pre_answer, "sandbox changed assistant real revenue")
    case("PAY05-12 sandbox invoice isolated from operational inventory and KPIs", sandbox)

    for length in (16, 64):
        def valid_boundary(length=length):
            data = dict(cash, payment_method="sandbox", request_id=reqid().replace("-", "")[:length] if length == 16 else uuid.uuid4().hex + uuid.uuid4().hex)
            order = checkout(cashier, data)["order"]
            check(order["payment_method"] == "sandbox", "valid boundary request key not accepted")
        case(f"PAY05-13 key length {length} accepted", valid_boundary)

    def independent_actor_scope():
        data = dict(cash, payment_method="sandbox", request_id=reqid())
        x, y = concurrent_clients(data, data, admin, cashier)
        check(status(x,201)["order"]["id"] != status(y,201)["order"]["id"], "different actors shared checkout identity")
    case("PAY05-14 actor scopes request keys independently", independent_actor_scope)

    def scarce_inventory():
        before = snapshot()
        check(Decimal(4200) <= before["milk"] < Decimal(8400), "fixture not in normal scarce-stock range")
        a = dict(cash, request_id=reqid(), cart=[{"id":coffee,"qty":120}])
        b = dict(a, request_id=reqid())
        x,y = concurrent_clients(a,b,admin,cashier)
        check(sorted([x[0],y[0]]) == [201,422], f"expected HTTP statuses 201/422, got {x[0]}/{y[0]}")
        after = snapshot()
        check(after["orders"]-before["orders"] == 1 and after["movements"]-before["movements"] == 2 and before["milk"]-after["milk"]==4200 and after["milk"]>=0, "scarce stock oversold or partial transaction effects")
    case("PAY05-15 distinct simultaneous sales cannot oversell last stock", scarce_inventory)

    app = Path(__file__).resolve().parent.parent
    evidence_files = ("api.php", "app/CafeService.php", "database/schema.sql", "database/demo_seed.sql")
    hashes = {name: sha256((app / name).read_bytes()).hexdigest() for name in evidence_files if (app / name).is_file()}
    payload = {"base": args.url, "completed_utc": datetime.now(timezone.utc).isoformat(), "code_sha256": hashes, "total": len(records), "pass": sum(r["outcome"]=="PASS" for r in records), "fail": sum(r["outcome"]=="FAIL" for r in records), "results": records}
    print(json.dumps({k:v for k,v in payload.items() if k!="results"}, ensure_ascii=False))
    if args.json:
        with args.json.open("w", encoding="utf-8") as f:
            json.dump(payload,f,ensure_ascii=False,indent=2)
            f.write("\n")
    return int(payload["fail"] > 0)


if __name__ == "__main__":
    raise SystemExit(main())
