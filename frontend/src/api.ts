export type User = {id:number;username:string;full_name:string;role:'admin'|'manager'|'cashier';is_active?:number};
export type MenuItem = {id:number;name:string;price:number;category_id:number|null;category_name:string|null;is_active:number};
export type Ingredient = {id:number;name:string;unit:string;stock_qty:number;min_qty:number;unit_cost:number};
export type Category={id:number;name:string};
export type Order={id:number;order_code:string;total:number;estimated_cost:number;payment_method:string;status:string;created_at:string;full_name?:string;items?:Array<{id:number;item_name:string;quantity:number;unit_price:number;line_total:number}>};
export type RecipeLine={ingredient_id:number;quantity:number;name:string;unit:string;stock_qty:number};
export type Movement={id:number;ingredient_name:string;unit:string;change_qty:number;movement_type:string;order_id:number|null;created_at:string;full_name:string;note:string};
export type ReportRow={day:string;orders:number;revenue:number;cost:number;gross_profit:number};
export type Dashboard={orders:number;revenue:number;menu_count:number;low_stock:number;gross_profit_today:number;recent:Order[];top_items:Array<{item_name:string;qty:number}>};
const ROOT='/CafeFlow_AI/api.php';
let token='';
export const setToken=(next:string)=>{token=next;};
export async function api<T>(action:string, payload?:unknown, params?:Record<string,string|number>):Promise<T>{
  const p=new URLSearchParams({action});Object.entries(params||{}).forEach(([k,v])=>p.set(k,String(v)));
  let res:Response;
  try {res=await fetch(`${ROOT}?${p}`,{method:payload===undefined?'GET':'POST',credentials:'same-origin',headers:{...(payload!==undefined?{'Content-Type':'application/json','X-CSRF-Token':token}:{})},body:payload===undefined?undefined:JSON.stringify(payload)});}
  catch {throw new Error('Không kết nối được máy chủ PHP. Kiểm tra XAMPP và cổng 8080.');}
  const data=await res.json().catch(()=>({error:'Phản hồi máy chủ không hợp lệ.'}));
  if(!res.ok)throw new Error(data.error||`HTTP ${res.status}`);
  return data as T;
}
export const money=(n:number|string|undefined)=>new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(Number(n||0));
export const number=(n:number|string|undefined)=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:3}).format(Number(n||0));
