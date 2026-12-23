<?php
declare(strict_types=1);
/** A request that clashes with data already saved (same checkout key, reused bank code): HTTP 409. */
final class ConflictException extends RuntimeException {}
final class CafeService {
    public function __construct(private PDO $db){}
    // Share the fraction of each stock pool consumed per serving, without costs or recipe weights.
    public function servingLimits(): array {
        $rows = $this->db->query('SELECT r.menu_item_id, r.ingredient_id, r.quantity, i.stock_qty
            FROM recipes r JOIN ingredients i ON i.id=r.ingredient_id
            JOIN menu_items m ON m.id=r.menu_item_id WHERE m.is_active=1');
        $limits = [];
        foreach ($rows as $row) {
            $stock = (float)$row['stock_qty'];
            $limits[$row['menu_item_id']][] = [
                (int)$row['ingredient_id'], $stock > 0 ? (float)$row['quantity'] / $stock : 2
            ];
        }
        return $limits;
    }

    public function all(string $table):array {
        if(!in_array($table,['categories','menu_items','ingredients','users'],true))throw new InvalidArgumentException('Unknown table');
        if($table==='menu_items') return $this->db->query('SELECT m.*,c.name AS category_name FROM menu_items m LEFT JOIN categories c ON c.id=m.category_id ORDER BY m.is_active DESC,m.name')->fetchAll();
        if($table==='ingredients')return $this->db->query('SELECT * FROM ingredients ORDER BY name')->fetchAll();
        if($table==='users')return $this->db->query('SELECT id,username,full_name,role,hourly_rate,pay_type,is_active,created_at,face_descriptor IS NOT NULL has_face FROM users ORDER BY id')->fetchAll();
        return $this->db->query('SELECT * FROM categories ORDER BY name')->fetchAll();
    }
    /** @param ?int $userId when set (cashier), sales figures only count that user's own orders. */
    public function dashboard(?int $userId=null):array {
        $own=$userId?" AND created_by=".(int)$userId:"";$ownO=$userId?" WHERE o.created_by=".(int)$userId:"";
        $a=$this->db->query("SELECT COUNT(*) orders,COALESCE(SUM(total),0) revenue FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at)=CURDATE()$own")->fetch();
        $a['low_stock']=$this->db->query('SELECT COUNT(*) FROM ingredients WHERE stock_qty<=min_qty')->fetchColumn();
        $a['menu_count']=$this->db->query('SELECT COUNT(*) FROM menu_items WHERE is_active=1')->fetchColumn();
        $a['recent']=$this->db->query("SELECT o.id,o.order_code,o.total,o.status,o.payment_method,o.created_at,o.order_type,o.table_label,u.full_name FROM orders o LEFT JOIN users u ON u.id=o.created_by$ownO ORDER BY o.id DESC LIMIT 8")->fetchAll();
        $a['revenue_yesterday']=$this->db->query("SELECT COALESCE(SUM(total),0) FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at)=CURDATE()-INTERVAL 1 DAY$own")->fetchColumn();
        $a['hourly']=$this->db->query("SELECT HOUR(created_at) hour,COUNT(*) orders,SUM(total) revenue FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at)=CURDATE()$own GROUP BY HOUR(created_at) ORDER BY hour")->fetchAll();
        $a['week']=$this->db->query("SELECT DATE(created_at) day,SUM(total) revenue,COUNT(*) orders FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at)>=CURDATE()-INTERVAL 6 DAY$own GROUP BY DATE(created_at) ORDER BY day")->fetchAll();
        $a['low_items']=$this->db->query('SELECT id,name,unit,stock_qty,min_qty FROM ingredients WHERE stock_qty<=min_qty ORDER BY stock_qty/NULLIF(min_qty,0) LIMIT 5')->fetchAll();
        return $a;
    }
    public function upsertMenu(array $v):void {
        $name=trim((string)$v['name']);if($name===''||strlen($name)>480) throw new DomainException('Tên món phải có 1–160 ký tự.');
        $price=(float)$v['price'];if($price<0||!is_finite($price))throw new DomainException('Giá món không hợp lệ.');
        $category=(int)$v['category_id'];$id=(int)($v['id']??0);$active=(int)($v['is_active']??1);
        $icon=mb_substr(trim((string)($v['icon']??'')),0,16);$desc=mb_substr(trim((string)($v['description']??'')),0,300);
        if($id){$s=$this->db->prepare('UPDATE menu_items SET name=?,category_id=?,price=?,is_active=?,icon=?,description=? WHERE id=?');$s->execute([$name,$category?:null,$price,$active,$icon?:null,$desc?:null,$id]);}
        else {$s=$this->db->prepare('INSERT INTO menu_items(name,category_id,price,is_active,icon,description) VALUES(?,?,?,?,?,?)');$s->execute([$name,$category?:null,$price,$active,$icon?:null,$desc?:null]);}
    }
    public function upsertIngredient(array $v):void {
        $name=trim((string)$v['name']);$unit=trim((string)$v['unit']);if($name===''||$unit==='')throw new DomainException('Tên và đơn vị là bắt buộc.');
        if(strlen($name)>480||strlen($unit)>60)throw new DomainException('Tên hoặc đơn vị quá dài.');
        $stock=(float)$v['stock_qty'];$min=(float)$v['min_qty'];$cost=(float)$v['unit_cost'];
        if(min($stock,$min,$cost)<0)throw new DomainException('Số lượng/chi phí không được âm.');
        $id=(int)($v['id']??0);
        $cat=mb_substr(trim((string)($v['category']??''))?:'Khác',0,60);
        if($id){$s=$this->db->prepare('UPDATE ingredients SET name=?,unit=?,min_qty=?,unit_cost=?,category=? WHERE id=?');$s->execute([$name,$unit,$min,$cost,$cat,$id]);}
        else {$s=$this->db->prepare('INSERT INTO ingredients(name,unit,stock_qty,min_qty,unit_cost,category) VALUES(?,?,?,?,?,?)');$s->execute([$name,$unit,$stock,$min,$cost,$cat]);}
    }
    public function restock(int $ingredientId,float $qty,int $userId,string $note):void {
        if($qty<=0||$qty>1000000)throw new DomainException('Số lượng nhập phải lớn hơn 0 và không vượt quá 1.000.000.');
        $this->db->beginTransaction();
        try{
            $s=$this->db->prepare('UPDATE ingredients SET stock_qty=stock_qty+? WHERE id=?');$s->execute([$qty,$ingredientId]);if(!$s->rowCount())throw new DomainException('Nguyên liệu không tồn tại.');
            $s=$this->db->prepare("INSERT INTO inventory_movements(ingredient_id,change_qty,movement_type,note,created_by) VALUES(?,?,'restock',?,?)");$s->execute([$ingredientId,$qty,$note,$userId]);
            $this->db->commit();
        }catch(Throwable $e){$this->db->rollBack();throw $e;}
    }
    public function recipe(int $menuId):array {
        $s=$this->db->prepare('SELECT r.ingredient_id,r.quantity,i.name,i.unit,i.stock_qty FROM recipes r JOIN ingredients i ON i.id=r.ingredient_id WHERE r.menu_item_id=? ORDER BY i.name');$s->execute([$menuId]);return $s->fetchAll();
    }
    public function saveRecipe(int $menuId,int $ingredientId,float $qty):void {
        if($qty<=0)throw new DomainException('Định lượng phải > 0.');
        $s=$this->db->prepare('INSERT INTO recipes(menu_item_id,ingredient_id,quantity) VALUES(?,?,?) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)');$s->execute([$menuId,$ingredientId,$qty]);
    }
    public function deleteRecipe(int $menuId,int $ingredientId):void {
        $s=$this->db->prepare('DELETE FROM recipes WHERE menu_item_id=? AND ingredient_id=?');$s->execute([$menuId,$ingredientId]);
    }
    /** @param array{discount?:float,order_type?:string,table_label?:string,cash_received?:?float} $opts */
    /**
     * Checkout. Extra opts for the POS (PAY-05):
     *  request_id         idempotency key (16–64 of A-Z a-z 0-9 _ -), unique per cashier: a retry with the same
     *                     cart returns the first invoice; the same key with a different cart is a conflict.
     *  transfer_reference bank transaction code (verified transfer); one code settles only one invoice.
     *  transfer_amount    amount on the bank statement, as a decimal string; must equal the invoice total.
     * Sandbox (Demo) invoices are recorded but never touch stock, revenue or reports.
     */
    public function createOrder(array $cart,string $method,int $userId,string $note='',array $opts=[]):int {
        if(!in_array($method,['cash','transfer','sandbox'],true))throw new DomainException('Phương thức thanh toán không hợp lệ.');
        $discount=(float)($opts['discount']??0);if($discount<0||!is_finite($discount))throw new DomainException('Giảm giá không hợp lệ.');
        // Discount bill: a percent (10/30/100…) or a fixed amount, always with a reason (Bảo vệ, DJ, Cổ đông, order lỗi…).
        $percent=(int)($opts['discount_percent']??0);if($percent<0||$percent>100)throw new DomainException('Phần trăm giảm giá phải từ 0 đến 100.');
        $reason=mb_substr(trim((string)($opts['discount_reason']??'')),0,60);
        $bank=$method==='transfer'?((int)($opts['bank']??1)===2?2:1):null;
        $type=(string)($opts['order_type']??'take_away');if(!in_array($type,['dine_in','take_away'],true))throw new DomainException('Hình thức phục vụ không hợp lệ.');
        $table=mb_substr(trim((string)($opts['table_label']??'')),0,30);
        $cashReceived=isset($opts['cash_received'])&&$opts['cash_received']!==null&&$opts['cash_received']!==''?(float)$opts['cash_received']:null;
        $note=mb_substr($note,0,500);
        $requestId=isset($opts['request_id'])?self::requestId($opts['request_id']):null;
        [$reference,$paidAmount]=$method==='transfer'&&array_key_exists('transfer_reference',$opts)
            ?[self::transferReference($opts['transfer_reference']),self::decimalString($opts['transfer_amount']??null)]:[null,null];
        $counts=[];
        foreach($cart as $line){$id=filter_var($line['id']??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);$qty=filter_var($line['qty']??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>1,'max_range'=>200]]);
            if(!$id||!$qty)throw new DomainException('Món hoặc số lượng không hợp lệ.');$counts[(int)$id]=($counts[(int)$id]??0)+(int)$qty;}
        if(!$counts||count($counts)>50)throw new DomainException('Chọn ít nhất một món, tối đa 50 loại.');
        foreach($counts as $quantity)if($quantity>200)throw new DomainException('Số lượng mỗi món tối đa 200.');
        ksort($counts,SORT_NUMERIC);
        // Same order = same items (any line order or split), payment, discount, table, note and bank reference.
        $hash=hash('sha256',json_encode([$method,$counts,$percent,$discount,$reason,$bank,$type,$table,$cashReceived,$note,$reference,$paidAmount],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_PRESERVE_ZERO_FRACTION));
        if($requestId!==null&&($done=$this->replay($userId,$requestId,$hash))!==null)return $done;
        $sandbox=$method==='sandbox';
        $this->db->beginTransaction();
        try{
            $menu=[];
            $find=$this->db->prepare('SELECT id,name,price,is_active FROM menu_items WHERE id=? FOR UPDATE');
            foreach($counts as $id=>$qty){$find->execute([$id]);$m=$find->fetch();if(!$m||!(int)$m['is_active'])throw new DomainException('Món không còn bán: '.$id);$menu[$id]=$m;}
            // Lock ingredient rows in stable order to reduce concurrent checkout deadlocks.
            $need=[];$recipes=[];$s=$this->db->prepare('SELECT ingredient_id,quantity FROM recipes WHERE menu_item_id=?');
            foreach($counts as $id=>$qty){$s->execute([$id]);$rows=$s->fetchAll();if(!$rows)throw new DomainException('Món '.$menu[$id]['name'].' chưa có công thức; chưa thể bán.');
                $recipes[$id]=$rows;foreach($rows as $r){$i=(int)$r['ingredient_id'];$need[$i]=($need[$i]??0)+(float)$r['quantity']*$qty;}}
            ksort($need,SORT_NUMERIC);
            $lock=$this->db->prepare('SELECT id,name,stock_qty,unit_cost FROM ingredients WHERE id=?'.($sandbox?'':' FOR UPDATE'));$stock=[];
            foreach($need as $id=>$required){$lock->execute([$id]);$i=$lock->fetch();if(!$i)throw new DomainException('Nguyên liệu không tồn tại: '.$id);
                if(!$sandbox&&(float)$i['stock_qty']+0.000001<$required)throw new DomainException('Không đủ '.$i['name'].': cần '.$required.', hiện có '.$i['stock_qty']);$stock[$id]=$i;}
            $subtotal=0;$cost=0;foreach($counts as $id=>$qty)$subtotal+=(float)$menu[$id]['price']*$qty;
            foreach($need as $id=>$required)$cost+=$required*(float)$stock[$id]['unit_cost'];
            if($percent>0)$discount=round($subtotal*$percent/100);
            if($discount>$subtotal)throw new DomainException('Giảm giá không được lớn hơn tổng tiền món.');
            if($discount>0&&$reason==='')throw new DomainException('Bill giảm giá cần ghi lý do (VD: Bảo vệ, DJ, Cổ đông, order lỗi).');
            $total=$subtotal-$discount;
            if($method==='cash'&&$cashReceived!==null&&$cashReceived+0.001<$total)throw new DomainException('Tiền khách đưa chưa đủ.');
            if($method!=='cash')$cashReceived=null;
            if($reference!==null){
                if(self::cents($paidAmount)!==(int)round($total*100))throw new DomainException('Số tiền chuyển khoản ('.$paidAmount.') không khớp tổng hóa đơn ('.number_format($total,0,',','.').').');
                $dup=$this->db->prepare('SELECT order_code FROM orders WHERE transfer_reference=?');$dup->execute([$reference]);
                if($code=$dup->fetchColumn())throw new ConflictException('Mã giao dịch '.$reference.' đã dùng cho hóa đơn '.$code.'.');
            }
            $code='CF'.date('ymdHis').strtoupper(bin2hex(random_bytes(3)));
            $s=$this->db->prepare("INSERT INTO orders(order_code,subtotal,discount,discount_percent,discount_reason,total,estimated_cost,payment_method,bank,status,order_type,table_label,cash_received,note,created_by,request_id,request_hash,transfer_reference,transfer_reconciled) VALUES(?,?,?,?,?,?,?,?,?,'paid',?,?,?,?,?,?,?,?,?)");
            $s->execute([$code,$subtotal,$discount,$percent,$discount>0?$reason:null,$total,$sandbox?0:$cost,$method,$bank,$type,$table!==''?$table:null,$cashReceived,$note,$userId,$requestId,$requestId!==null?$hash:null,$reference,$reference!==null?1:0]);$orderId=(int)$this->db->lastInsertId();
            $line=$this->db->prepare('INSERT INTO order_items(order_id,menu_item_id,item_name,quantity,unit_price,line_total) VALUES(?,?,?,?,?,?)');
            foreach($counts as $id=>$qty){$m=$menu[$id];$line->execute([$orderId,$id,$m['name'],$qty,$m['price'],(float)$m['price']*$qty]);}
            if(!$sandbox){ // Demo invoices never move real stock.
                $sub=$this->db->prepare('UPDATE ingredients SET stock_qty=stock_qty-? WHERE id=?');
                $move=$this->db->prepare("INSERT INTO inventory_movements(ingredient_id,change_qty,movement_type,order_id,note,created_by) VALUES(? ,? ,'sale',?,'Xuất theo hóa đơn',?)");
                foreach($need as $id=>$required){$sub->execute([$required,$id]);$move->execute([$id,-$required,$orderId,$userId]);}
            }
            $this->db->commit();return $orderId;
        }catch(PDOException $e){
            $this->db->rollBack();
            // Lost a race with a simultaneous request: the same key (return its invoice) or the same bank code.
            if($e->getCode()==='23000'&&$requestId!==null&&str_contains($e->getMessage(),'uq_orders_request')&&($done=$this->replay($userId,$requestId,$hash))!==null)return $done;
            if($e->getCode()==='23000'&&str_contains($e->getMessage(),'uq_orders_transfer_ref'))throw new ConflictException('Mã giao dịch '.$reference.' đã dùng cho hóa đơn khác.');
            throw $e;
        }catch(Throwable $e){$this->db->rollBack();throw $e;}
    }
    /** Invoice id already created with this key, or null; a different cart under the same key is a conflict. */
    private function replay(int $userId,string $requestId,string $hash):?int {
        $s=$this->db->prepare('SELECT id,request_hash FROM orders WHERE created_by=? AND request_id=?');$s->execute([$userId,$requestId]);$o=$s->fetch();
        if(!$o)return null;
        if(!hash_equals((string)$o['request_hash'],$hash))throw new ConflictException('Mã thanh toán này đã dùng cho một đơn khác. Tải lại POS rồi thử lại.');
        return (int)$o['id'];
    }
    public static function requestId(mixed $v):string {
        if(!is_string($v)||!preg_match('/^[A-Za-z0-9_-]{16,64}$/',$v))throw new DomainException('Mã yêu cầu thanh toán (request_id) phải gồm 16–64 ký tự chữ, số, - hoặc _.');
        return $v;
    }
    /** Bank codes are compared without surrounding spaces and case: " qa-ref-1 " = "QA-REF-1". */
    public static function transferReference(mixed $v):string {
        $ref=is_string($v)?strtoupper(trim($v)):'';
        if(!preg_match('/^[A-Z0-9][A-Z0-9._\/-]{3,63}$/',$ref))throw new DomainException('Nhập mã giao dịch ngân hàng (4–64 ký tự chữ, số, . _ / -).');
        return $ref;
    }
    /** "58000", "58000.5", "58000.00" → "58000.00"; numbers, exponents and negatives are refused. */
    public static function decimalString(mixed $v):string {
        if(!is_string($v)||!preg_match('/^\d{1,12}(\.\d{1,2})?$/',trim($v)))throw new DomainException('Số tiền chuyển khoản phải là chuỗi số thập phân, VD "58000" hoặc "58000.00".');
        [$whole,$frac]=array_pad(explode('.',trim($v)),2,'');
        return (ltrim($whole,'0')?:'0').'.'.str_pad($frac,2,'0');
    }
    private static function cents(string $decimal):int {[$whole,$frac]=explode('.',$decimal);return (int)$whole*100+(int)$frac;}
    public function order(int $id):array {
        $s=$this->db->prepare('SELECT o.*,u.full_name FROM orders o LEFT JOIN users u ON u.id=o.created_by WHERE o.id=?');$s->execute([$id]);$o=$s->fetch();if(!$o)throw new DomainException('Không tìm thấy hóa đơn.');
        $s=$this->db->prepare('SELECT * FROM order_items WHERE order_id=?');$s->execute([$id]);$o['items']=$s->fetchAll();return $o;
    }
    public function orders(array $f=[]):array{
        $where=[];$args=[];
        if(!empty($f['from'])){$where[]='DATE(o.created_at)>=?';$args[]=$f['from'];}
        if(!empty($f['to'])){$where[]='DATE(o.created_at)<=?';$args[]=$f['to'];}
        if(!empty($f['status'])&&in_array($f['status'],['paid','cancelled'],true)){$where[]='o.status=?';$args[]=$f['status'];}
        if(!empty($f['created_by'])){$where[]='o.created_by=?';$args[]=(int)$f['created_by'];}
        if(!empty($f['q'])){$where[]='(o.order_code LIKE ? OR o.table_label LIKE ?)';$like='%'.$f['q'].'%';$args[]=$like;$args[]=$like;}
        $sql='SELECT o.id,o.order_code,o.created_at,o.subtotal,o.discount,o.total,o.estimated_cost,o.payment_method,o.status,o.order_type,o.table_label,u.full_name,(SELECT COALESCE(SUM(quantity),0) FROM order_items WHERE order_id=o.id) item_count FROM orders o LEFT JOIN users u ON u.id=o.created_by'.($where?' WHERE '.implode(' AND ',$where):'').' ORDER BY o.id DESC LIMIT 300';
        $s=$this->db->prepare($sql);$s->execute($args);return $s->fetchAll();
    }
    /** Cancel a paid order and return every ingredient it consumed to stock, atomically. */
    public function cancelOrder(int $id,int $userId,string $reason):void {
        $reason=mb_substr(trim($reason),0,300);if($reason==='')throw new DomainException('Vui lòng nhập lý do hủy.');
        $this->db->beginTransaction();
        try{
            $s=$this->db->prepare('SELECT id,status,order_code FROM orders WHERE id=? FOR UPDATE');$s->execute([$id]);$o=$s->fetch();
            if(!$o)throw new DomainException('Không tìm thấy hóa đơn.');
            if($o['status']!=='paid')throw new DomainException('Hóa đơn đã được hủy trước đó.');
            $s=$this->db->prepare("SELECT ingredient_id,SUM(change_qty) qty FROM inventory_movements WHERE order_id=? AND movement_type='sale' GROUP BY ingredient_id ORDER BY ingredient_id");$s->execute([$id]);
            $add=$this->db->prepare('UPDATE ingredients SET stock_qty=stock_qty+? WHERE id=?');
            $move=$this->db->prepare("INSERT INTO inventory_movements(ingredient_id,change_qty,movement_type,order_id,note,created_by) VALUES(?,?,'cancel',?,?,?)");
            foreach($s->fetchAll() as $r){$back=-(float)$r['qty'];if($back<=0)continue;$add->execute([$back,$r['ingredient_id']]);$move->execute([$r['ingredient_id'],$back,$id,'Hoàn kho do hủy '.$o['order_code'],$userId]);}
            $this->db->prepare("UPDATE orders SET status='cancelled',cancelled_at=NOW(),cancelled_by=?,cancel_reason=? WHERE id=?")->execute([$userId,$reason,$id]);
            $this->db->commit();
        }catch(Throwable $e){$this->db->rollBack();throw $e;}
    }
    /** Stock count: set the counted quantity and log the difference as an adjustment. */
    /** Write-off (hủy hàng): spoiled, spilled or expired stock, with a reason. */
    public function waste(int $ingredientId,float $qty,int $userId,string $note):void {
        if($qty<=0||$qty>1000000)throw new DomainException('Số lượng hủy phải lớn hơn 0.');
        if(trim($note)==='')throw new DomainException('Nhập lý do hủy (hư, đổ, hết hạn…).');
        $this->db->beginTransaction();
        try{
            $s=$this->db->prepare('UPDATE ingredients SET stock_qty=stock_qty-? WHERE id=?');$s->execute([$qty,$ingredientId]);if(!$s->rowCount())throw new DomainException('Nguyên liệu không tồn tại.');
            $this->db->prepare("INSERT INTO inventory_movements(ingredient_id,change_qty,movement_type,note,created_by) VALUES(?,?,'waste',?,?)")->execute([$ingredientId,-$qty,mb_substr($note,0,300),$userId]);
            $this->db->commit();
        }catch(Throwable $e){$this->db->rollBack();throw $e;}
    }
    /**
     * Stock in/out report (Nhập – Xuất – Tồn) for [from, to]: opening, received, used by sales (net of cancels),
     * written off, count variance, closing; quantities and value at the current unit cost.
     */
    public function stockReport(string $from,string $to):array {
        $s=$this->db->prepare("SELECT i.id,i.name,i.unit,i.category,i.unit_cost,i.min_qty,i.stock_qty,
            COALESCE(SUM(CASE WHEN m.created_at>=? THEN m.change_qty END),0) since_from,
            COALESCE(SUM(CASE WHEN m.created_at>? THEN m.change_qty END),0) since_to,
            COALESCE(SUM(CASE WHEN m.created_at>=? AND m.created_at<=? AND m.movement_type='restock' THEN m.change_qty END),0) received,
            COALESCE(-SUM(CASE WHEN m.created_at>=? AND m.created_at<=? AND m.movement_type IN ('sale','cancel') THEN m.change_qty END),0) used,
            COALESCE(-SUM(CASE WHEN m.created_at>=? AND m.created_at<=? AND m.movement_type='waste' THEN m.change_qty END),0) wasted,
            COALESCE(SUM(CASE WHEN m.created_at>=? AND m.created_at<=? AND m.movement_type='adjust' THEN m.change_qty END),0) variance
            FROM ingredients i LEFT JOIN inventory_movements m ON m.ingredient_id=i.id AND m.created_at>=?
            GROUP BY i.id ORDER BY i.category,i.name");
        $a="$from 00:00:00";$b="$to 23:59:59";
        $s->execute([$a,$b,$a,$b,$a,$b,$a,$b,$a,$b,$a]);
        $days=max(1,(strtotime($to)-strtotime($from))/86400+1);
        return array_map(function(array $r)use($days):array{
            $r['opening']=round((float)$r['stock_qty']-(float)$r['since_from'],3);
            $r['closing']=round((float)$r['stock_qty']-(float)$r['since_to'],3);
            $r['daily_use']=round((float)$r['used']/$days,3);
            $r['value']=round(max(0,$r['closing'])*(float)$r['unit_cost']);
            $r['used_value']=round((float)$r['used']*(float)$r['unit_cost']);
            $r['wasted_value']=round((float)$r['wasted']*(float)$r['unit_cost']);
            unset($r['since_from'],$r['since_to']);return $r;
        },$s->fetchAll());
    }
    public function adjustStock(int $ingredientId,float $counted,int $userId,string $note):void {
        if($counted<0||$counted>100000000)throw new DomainException('Số lượng kiểm kê không hợp lệ.');
        $this->db->beginTransaction();
        try{
            $s=$this->db->prepare('SELECT stock_qty FROM ingredients WHERE id=? FOR UPDATE');$s->execute([$ingredientId]);$cur=$s->fetchColumn();
            if($cur===false)throw new DomainException('Nguyên liệu không tồn tại.');
            $diff=$counted-(float)$cur;
            if(abs($diff)>0.0000001){
                $this->db->prepare('UPDATE ingredients SET stock_qty=? WHERE id=?')->execute([$counted,$ingredientId]);
                $this->db->prepare("INSERT INTO inventory_movements(ingredient_id,change_qty,movement_type,note,created_by) VALUES(?,?,'adjust',?,?)")->execute([$ingredientId,$diff,mb_substr($note!==''?$note:'Kiểm kê',0,300),$userId]);
            }
            $this->db->commit();
        }catch(Throwable $e){$this->db->rollBack();throw $e;}
    }
    public const SETTING_KEYS=['store_name','store_address','store_phone','wifi_password','receipt_footer','bank_name','bank_bin','bank_account','bank_holder',
        'bank2_name','bank2_bin','bank2_account','bank2_holder','opening_cash','reserve_fund','late_step_minutes','late_step_amount','pay_rate_day','pay_rate_eve','pay_rate_night','allowance_day','allowance_min_hours','full_base','full_days','full_allowance_days','ot_multiplier'];
    public function settings():array {
        $out=array_fill_keys(self::SETTING_KEYS,'');
        try{foreach($this->db->query('SELECT setting_key,setting_value FROM settings') as $r)if(array_key_exists($r['setting_key'],$out))$out[$r['setting_key']]=$r['setting_value'];}
        catch(PDOException){/* settings table not migrated yet */}
        return $out;
    }
    public function saveSettings(array $values):void {
        $s=$this->db->prepare('INSERT INTO settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
        foreach(self::SETTING_KEYS as $k){if(!array_key_exists($k,$values))continue;$v=trim((string)$values[$k]);if(mb_strlen($v)>1000)throw new DomainException("Giá trị $k quá dài.");
            if(in_array($k,['opening_cash','reserve_fund','late_step_minutes','late_step_amount','pay_rate_day','pay_rate_eve','pay_rate_night','allowance_day','allowance_min_hours','full_base','full_days','full_allowance_days','ot_multiplier'],true)&&($v===''||!ctype_digit($v)))throw new DomainException('Tiền két, quỹ dự phòng, mức phạt và mức lương phải là số.');
            if(in_array($k,['late_step_minutes','full_days','full_allowance_days','ot_multiplier'],true)&&(int)$v<1)throw new DomainException('Số phút mỗi mức phạt phải ≥ 1.');
            if(in_array($k,['bank_bin','bank2_bin'],true)&&$v!==''&&!preg_match('/^\d{6}$/',$v))throw new DomainException('Mã BIN ngân hàng gồm 6 chữ số.');
            if(in_array($k,['bank_account','bank2_account'],true)&&$v!==''&&!preg_match('/^[0-9A-Za-z]{4,30}$/',$v))throw new DomainException('Số tài khoản không hợp lệ.');
            $s->execute([$k,$v]);}
    }
    public function changePassword(int $userId,string $old,string $new):void {
        if(strlen($new)<10)throw new DomainException('Mật khẩu mới phải có ít nhất 10 ký tự.');
        $s=$this->db->prepare('SELECT password_hash FROM users WHERE id=?');$s->execute([$userId]);$hash=$s->fetchColumn();
        if(!$hash||!password_verify($old,$hash))throw new DomainException('Mật khẩu hiện tại không đúng.');
        $this->db->prepare('UPDATE users SET password_hash=? WHERE id=?')->execute([password_hash($new,PASSWORD_DEFAULT),$userId]);
    }
    public function reportDetail(string $from,string $to):array {
        $q=function(string $sql)use($from,$to):array{$s=$this->db->prepare($sql);$s->execute([$from,$to]);return $s->fetchAll();};
        return [
            'items'=>$this->report($from,$to),
            'top_items'=>$q("SELECT oi.item_name,SUM(oi.quantity) qty,SUM(oi.line_total) revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='paid' AND o.payment_method<>'sandbox' AND DATE(o.created_at) BETWEEN ? AND ? GROUP BY oi.item_name ORDER BY qty DESC LIMIT 10"),
            'payments'=>$q("SELECT payment_method,COUNT(*) orders,SUM(total) revenue FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at) BETWEEN ? AND ? GROUP BY payment_method"),
            'hours'=>$q("SELECT HOUR(created_at) hour,COUNT(*) orders,SUM(total) revenue FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at) BETWEEN ? AND ? GROUP BY HOUR(created_at) ORDER BY hour"),
            'cancelled'=>$q("SELECT COUNT(*) orders,COALESCE(SUM(total),0) value FROM orders WHERE status='cancelled' AND DATE(created_at) BETWEEN ? AND ?")[0],
        ];
    }
    public function report(string $from,string $to):array {
        $s=$this->db->prepare("SELECT DATE(created_at) day,COUNT(*) orders,SUM(total) revenue,SUM(estimated_cost) cost, SUM(total-estimated_cost) gross_profit FROM orders WHERE status='paid' AND payment_method<>'sandbox' AND DATE(created_at) BETWEEN ? AND ? GROUP BY DATE(created_at) ORDER BY day DESC");$s->execute([$from,$to]);return $s->fetchAll();
    }
}
