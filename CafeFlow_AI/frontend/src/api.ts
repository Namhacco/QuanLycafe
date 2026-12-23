export type Role='admin'|'manager'|'cashier'|'staff';
export type User={id:number;username:string;full_name:string;role:Role;hourly_rate?:number;pay_type?:'part'|'full';has_face?:number;is_active?:number;created_at?:string};
export type MenuItem={id:number;name:string;price:number;category_id:number|null;category_name:string|null;is_active:number;icon?:string|null;description?:string|null};
export type Ingredient={id:number;name:string;unit:string;stock_qty:number;min_qty:number;unit_cost:number;category:string};
export type Category={id:number;name:string};
export type OrderLine={id:number;item_name:string;quantity:number;unit_price:number;line_total:number};
export type Order={id:number;order_code:string;subtotal?:number|null;discount?:number;discount_percent?:number;discount_reason?:string|null;bank?:number|null;total:number;estimated_cost:number;payment_method:'cash'|'transfer'|'sandbox';status:'paid'|'cancelled';created_at:string;full_name?:string;order_type?:'dine_in'|'take_away';table_label?:string|null;cash_received?:number|null;note?:string|null;cancel_reason?:string|null;cancelled_at?:string|null;item_count?:number;transfer_reference?:string|null;transfer_reconciled?:number;items?:OrderLine[]};
export type RecipeLine={ingredient_id:number;quantity:number;name:string;unit:string;stock_qty:number};
export type Movement={id:number;ingredient_name:string;unit:string;change_qty:number;movement_type:'sale'|'restock'|'adjust'|'cancel'|'waste';order_id:number|null;created_at:string;full_name:string;note:string|null};
export type ReportRow={day:string;orders:number;revenue:number;cost:number;gross_profit:number};
export type Report={items:ReportRow[];top_items:{item_name:string;qty:number;revenue:number}[];payments:{payment_method:string;orders:number;revenue:number}[];hours:{hour:number;orders:number;revenue:number}[];cancelled:{orders:number;value:number}};
export type Dashboard={scope:'mine'|'store';orders:number;revenue:number;revenue_yesterday:number;menu_count:number;low_stock:number;gross_profit_today:number|null;recent:Order[];top_items:{item_name:string;qty:number}[];hourly:{hour:number;orders:number;revenue:number}[];week:{day:string;revenue:number;orders:number}[];low_items:Ingredient[];on_shift:OnShift[];my_shift:{id:number;check_in:string}|null};
export type OnShift={id:number;full_name:string;role:Role;check_in:string};
export type Shift={id:number;user_id:number;full_name:string;check_in:string;check_out:string|null;note:string|null;hours:number;face_match:number|null;has_photo:number;late_minutes:number;late_penalty:number;missed?:number;fine?:number};
export type PayRow={user_id:number;full_name:string;username:string;role:Role;pay_type:'part'|'full';base_salary:number;hourly_rate:number;days:number;cong:number;hours:number;hours_day:number;hours_eve:number;hours_night:number;
  salary:number;allowance:number;ot_hours:number;ot_pay:number;base:number;bonus:number;extra_allowance:number;deduction:number;penalty:number;late_count:number;late_minutes:number;working:number;gross:number;net:number;note:string;
  shifts?:PayShift[];overtime?:{id:number;start_at:string;minutes:number;reason:string;pay:number}[]};
export type PayShift={id:number;day:string;check_in:string;check_out:string|null;plan:string|null;paid:string|null;hours:number;day_h:number;eve_h:number;night_h:number;pay:number;late_minutes:number;late_penalty:number;missed?:number;fine?:number;note:string|null};
export type PayRules={pay_rate_day:number;pay_rate_eve:number;pay_rate_night:number;allowance_day:number;allowance_min_hours:number;full_base:number;full_days:number;full_allowance_days:number;ot_multiplier:number};
export type Overtime={id:number;user_id:number;full_name:string;start_at:string;minutes:number;reason:string;status:'pending'|'approved'|'rejected'|'cancelled';decided_name:string|null};
export type Plan={id:number;user_id:number;full_name:string;role:Role;day:string;start_time:string;end_time:string;status:'work'|'off';note:string|null;pending:'off'|'swap'|null};
export type Week={from:string;to:string;items:Plan[];people:{id:number;full_name:string;role:Role}[]};
export type ShiftRequest={id:number;schedule_id:number;user_id:number;full_name:string;type:'off'|'swap';to_user_id:number|null;to_name:string|null;reason:string;status:'pending'|'approved'|'rejected'|'cancelled';day:string;start_time:string;end_time:string;decided_name:string|null;created_at:string};
export type CafeTable={id:number;name:string;area:string;seats:number;is_active:number;last_order_at:string|null};
export type Settings={store_name:string;store_address:string;store_phone:string;wifi_password:string;receipt_footer:string;bank_name:string;bank_bin:string;bank_account:string;bank_holder:string;
  bank2_name:string;bank2_bin:string;bank2_account:string;bank2_holder:string;opening_cash:string;reserve_fund:string;late_step_minutes:string;late_step_amount:string;
  pay_rate_day:string;pay_rate_eve:string;pay_rate_night:string;allowance_day:string;allowance_min_hours:string;full_base:string;full_days:string;full_allowance_days:string;ot_multiplier:string};
export type Session={user:User|null;csrf:string};

/** API endpoint. Override at build time with VITE_API_URL (e.g. http://192.168.1.5:8080/CafeFlow_AI/api.php). */
export const API_ROOT:string=import.meta.env.VITE_API_URL||'/CafeFlow_AI/api.php';
let token='';
export const setToken=(next:string)=>{token=next;};

export class ApiError extends Error{constructor(message:string,public status:number){super(message);}}
export async function api<T>(action:string,payload?:unknown,params?:Record<string,string|number|undefined>):Promise<T>{
  const p=new URLSearchParams({action});
  Object.entries(params||{}).forEach(([k,v])=>{if(v!==undefined&&v!=='')p.set(k,String(v));});
  let res:Response;
  try{
    res=await fetch(`${API_ROOT}?${p}`,{method:payload===undefined?'GET':'POST',credentials:'same-origin',
      headers:payload!==undefined?{'Content-Type':'application/json','X-CSRF-Token':token}:{},
      body:payload===undefined?undefined:JSON.stringify(payload)});
  }catch{throw new ApiError('Không kết nối được máy chủ. Kiểm tra XAMPP (Apache + MySQL).',0);}
  const data=await res.json().catch(()=>({error:'Phản hồi máy chủ không hợp lệ.'}));
  if(!res.ok)throw new ApiError(data.error||`HTTP ${res.status}`,res.status);
  return data as T;
}

const vnd=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});
export const money=(n:number|string|undefined|null)=>`${vnd.format(Number(n||0))} ₫`;
export const compactMoney=(n:number|string|undefined|null)=>{const v=Number(n||0);if(Math.abs(v)>=1e9)return `${(v/1e9).toFixed(1).replace('.0','')} tỷ`;if(Math.abs(v)>=1e6)return `${(v/1e6).toFixed(1).replace('.0','')} tr`;if(Math.abs(v)>=1e3)return `${Math.round(v/1e3)}k`;return String(v);};
export const number=(n:number|string|undefined|null)=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:3}).format(Number(n||0));
export const parseDate=(s:string)=>new Date(s.replace(' ','T'));
export const timeOf=(s:string)=>parseDate(s).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
export const dateLabel=(s:string)=>{const d=parseDate(s);const today=new Date();const y=new Date();y.setDate(today.getDate()-1);
  if(d.toDateString()===today.toDateString())return 'Hôm nay';if(d.toDateString()===y.toDateString())return 'Hôm qua';
  return d.toLocaleDateString('vi-VN',{weekday:'long',day:'numeric',month:'numeric',year:'numeric'});};
export const isoDay=(d:Date)=>d.toLocaleDateString('en-CA');
export const PAYMENT_LABEL:Record<string,string>={cash:'Tiền mặt',transfer:'Chuyển khoản',sandbox:'Demo'};
/** Role codes in the database: admin = owner, manager = leader, cashier = sells, staff = regular staff (menu, schedule, own pay). */
export const ROLE_LABEL:Record<Role,string>={admin:'Chủ quán',manager:'Leader',cashier:'Thu ngân',staff:'Nhân viên'};
export const isLead=(r:Role)=>r==='admin'||r==='manager';
export const isOwner=(r:Role)=>r==='admin';
export const thisMonth=()=>new Date().toLocaleDateString('en-CA').slice(0,7);
/** VietQR image for bank 1 or bank 2 of the store settings ('' when not configured). */
export const vietQr=(s:Settings,amount:number,info:string,bank:1|2=1)=>{
  const [bin,acc,holder]=bank===2?[s.bank2_bin,s.bank2_account,s.bank2_holder]:[s.bank_bin,s.bank_account,s.bank_holder];
  return bin&&acc?`https://img.vietqr.io/image/${bin}-${encodeURIComponent(acc)}-compact2.png?amount=${Math.round(amount)}&addInfo=${encodeURIComponent(info)}&accountName=${encodeURIComponent(holder)}`:'';
};

export type Expense={id:number;day:string;amount:number;description:string;source:'ket'|'du_phong';full_name:string;created_by:number};
export type DiscountBill={id:number;order_code:string;table_label:string|null;subtotal:number;discount:number;discount_percent:number;discount_reason:string;full_name:string};
export type DailyReport={day:string;orders:number;revenue:number;discount:number;cash:number;bank1:number;bank2:number;other:number;bank1_name:string;bank2_name:string;
  opening_cash:number;reserve:number;chi_ket:number;chi_dp:number;refill:number;total_spent:number;remain:number;expected_drawer:number;counted_cash:number|null;surplus:number|null;
  bills:DiscountBill[];cancelled:{id:number;order_code:string;total:number;cancel_reason:string|null}[];expenses:Expense[];
  closed:{closed_by_name:string;closed_at:string;note:string|null}|null;text:string};
export type Forecast={id:number;name:string;unit:string;stock_qty:number;min_qty:number;daily_use:number;days_left:number|null;status:'out'|'low'|'soon'|'ok';order_qty:number};
export type Alert={level:'bad'|'warning'|'neutral';title:string;text:string;link:string};
/** Bill number printed on the paper report: the order id on 6 digits. */
export const billNo=(id:number)=>String(id).padStart(6,'0');
export const DISCOUNT_REASONS=['Khách quen','Nhân viên','Bảo vệ','DJ','Cổ đông','Order lỗi','Khác'];