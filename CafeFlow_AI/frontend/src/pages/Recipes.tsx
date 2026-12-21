import {useState} from 'react';
import {Trash2} from 'lucide-react';
import {isOwner, money, number, type Ingredient, type MenuItem, type RecipeLine} from '../api';
import {useApp} from '../App';
import {Btn, Empty, Field, Group, Loading, PageTitle, Panel, Row, useAction, useAsk, useData} from '../ui';

export default function Recipes() {
  const ask = useAsk();
  const owner = isOwner(useApp().user.role); // costs and margin are owner-only; leaders edit quantities
  const menu = useData<{items: MenuItem[]}>('menu');
  const ingredients = useData<{items: Ingredient[]}>('ingredients');
  const [picked, setPicked] = useState(0);
  const [ingredientId, setIngredientId] = useState(0);
  const [qty, setQty] = useState(1);

  const menuId = picked || menu.data?.items[0]?.id || 0;
  const item = menu.data?.items.find(x => x.id === menuId);
  const recipe = useData<{items: RecipeLine[]}>('recipe', {menu_id: menuId}, menuId > 0);
  const add = useAction('recipe_save', {success: 'Đã lưu định lượng'});
  const remove = useAction('recipe_delete', {success: 'Đã bỏ nguyên liệu'});

  // Cost per serving = Σ quantity × unit cost.
  const costOf = (l: RecipeLine) => Number(l.quantity) * Number(ingredients.data?.items.find(i => i.id === Number(l.ingredient_id))?.unit_cost || 0);
  const cost = (recipe.data?.items || []).reduce((s, l) => s + costOf(l), 0);
  const price = Number(item?.price || 0);

  return <>
    <PageTitle label="RECIPE ENGINE" title={<>Mỗi công thức, <em>mỗi tiêu chuẩn.</em></>} desc="Định lượng dùng để trừ nguyên liệu tự động trong giao dịch POS."/>
    <div className="two-cols">
      <Panel title="Chọn món cần cấu hình">
        <select value={menuId} onChange={e => setPicked(Number(e.target.value))}>
          {menu.data?.items.map(x => <option key={x.id} value={x.id}>{x.icon} {x.name}</option>)}
        </select>
        {owner ? <div className="stats-grid stats-three" style={{margin: '16px 0'}}>
          <div className="stat-card"><div className="stat-head"><span>Giá vốn</span></div><div className="stat-value">{money(cost)}</div></div>
          <div className="stat-card"><div className="stat-head"><span>Giá bán</span></div><div className="stat-value">{money(price)}</div></div>
          <div className="stat-card"><div className="stat-head"><span>Biên lãi</span></div><div className="stat-value">{price ? Math.round((price - cost) / price * 100) : 0}%</div></div>
        </div> : <p className="row-sub" style={{margin: '12px 0'}}>Giá bán {money(price)}</p>}
        {recipe.isLoading ? <Loading/> : recipe.data?.items.length ? <Group>
          {recipe.data.items.map(l =>
            <Row key={l.ingredient_id} title={l.name} sub={`${number(l.quantity)} ${l.unit} / 1 món${owner ? ` · ${money(costOf(l))}` : ''}`} right={
              <button className="icon-btn" aria-label="Bỏ" onClick={async () => {
                if (await ask({title: `Bỏ ${l.name} khỏi công thức?`, ok: 'Bỏ', danger: true})) remove.mutate({menu_item_id: menuId, ingredient_id: l.ingredient_id});
              }}><Trash2 size={16}/></button>}/>)}
        </Group> : <Empty text="Món này chưa có công thức; POS sẽ chưa bán được món này."/>}
      </Panel>

      <Panel title="Bổ sung định lượng" subtitle="Nếu nguyên liệu đã có, định lượng sẽ được cập nhật">
        <Group>
          <Field label="Nguyên liệu">
            <select value={ingredientId} onChange={e => setIngredientId(Number(e.target.value))}>
              <option value={0}>Chọn…</option>
              {ingredients.data?.items.map(x => <option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)}
            </select>
          </Field>
          <Field label="Định lượng / 1 món"><input type="number" min={0.001} step="any" value={qty} onChange={e => setQty(Number(e.target.value))}/></Field>
        </Group>
        <Btn full disabled={!menuId || !ingredientId || qty <= 0 || add.isPending}
          onClick={() => add.mutate({menu_item_id: menuId, ingredient_id: ingredientId, quantity: qty})}>Lưu vào công thức</Btn>
      </Panel>
    </div>
    <Preps/>
  </>;
}

/** Base preparations made in batches (foam, syrup, brewed tea…), from the store's "Set up nguyên liệu" sheet. */
function Preps() {
  const q = useData<{items: {id: number; name: string; ingredients: string; method: string}[]}>('preps');
  return <Panel title="Set up nguyên liệu (pha nền)">
    {q.data?.items.length ? <div className="prep-grid">{q.data.items.map(p => <div key={p.id} className="prep-card">
      <h4>{p.name}</h4><p className="prep-ing">{p.ingredients}</p><p>{p.method}</p>
    </div>)}</div> : <Empty text="Chưa có công thức pha nền"/>}
  </Panel>;
}
