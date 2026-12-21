import {useState} from 'react';
import {Plus, Trash2} from 'lucide-react';
import {isLead, money, type Category, type MenuItem} from '../api';
import {useApp} from '../App';
import {Async, Btn, Field, Group, PageTitle, Panel, Row, SearchBox, Sheet, SheetAction, Status, Switch, useAction, useAsk, useData} from '../ui';

const ICONS = ['☕', '🥛', '🧋', '🍵', '🫖', '🍑', '🍋', '🍓', '🥭', '🍫', '🧃', '🥤', '🍹', '🍰', '🥐', '🍪', '🧁', '🍩', '🥪', '🍞', '🍮', '🍦', '🥥', '🍊'];
type Form = {id: number; name: string; price: number; category_id: number; is_active: boolean; icon: string};

export default function MenuPage() {
  const {user} = useApp();
  const canEdit = isLead(user.role);
  const ask = useAsk();
  const q = useData<{items: MenuItem[]; categories: Category[]}>('menu');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [newCategory, setNewCategory] = useState('');

  const save = useAction<Form>('menu_save', {success: 'Đã lưu món', after: () => setForm(null)});
  const remove = useAction<{id: number}>('menu_delete', {success: 'Đã xóa món', after: () => setForm(null)});
  const saveCategory = useAction<{name: string}>('category_save', {success: 'Đã thêm danh mục', after: () => setNewCategory('')});
  const removeCategory = useAction<{id: number}>('category_delete', {success: 'Đã xóa danh mục'});

  const edit = (x?: MenuItem) => setForm({
    id: x?.id || 0, name: x?.name || '', price: Number(x?.price || 0),
    category_id: Number(x?.category_id || 0), is_active: x ? !!Number(x.is_active) : true, icon: x?.icon || '☕',
  });
  const set = (patch: Partial<Form>) => setForm(f => f && {...f, ...patch});
  const items = (q.data?.items || []).filter(x => x.name.toLowerCase().includes(search.toLowerCase()));

  const onDelete = async () => {
    if (form && await ask({title: `Xóa “${form.name}”?`, message: 'Công thức của món cũng bị xóa.', ok: 'Xóa', danger: true})) remove.mutate({id: form.id});
  };

  return <>
    <PageTitle label="MENU STUDIO" title={<>Thiết kế <em>thực đơn.</em></>} desc="Mọi thay đổi giá bán sẽ tự động cập nhật tại POS."
      action={canEdit && <Btn onClick={() => edit()}><Plus size={17}/> Thêm món</Btn>}/>
    <Async q={q}>
      <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Tìm món ăn/uống..."/><Status>{items.length} sản phẩm</Status></div>
      <div className="menu-grid">
        {items.map((x, i) =>
          <div className="menu-card" key={x.id}>
            <div className={`menu-card-art visual-${i % 5}`}><span className="product-emoji">{x.icon || '☕'}</span></div>
            <div className="menu-card-content">
              <div className="row-between"><span className="eyebrow">{x.category_name || 'Chưa phân loại'}</span>
                <Status kind={Number(x.is_active) ? 'ok' : 'neutral'}>{Number(x.is_active) ? 'Đang bán' : 'Tạm ngưng'}</Status></div>
              <h3>{x.name}</h3>
              <div className="row-between"><strong className="price-text">{money(x.price)}</strong>{canEdit && <Btn variant="outline" onClick={() => edit(x)}>Chỉnh sửa</Btn>}</div>
            </div>
          </div>)}
      </div>

      {canEdit && <Panel title="Danh mục sản phẩm" subtitle="Xóa danh mục không xóa món; món chuyển sang “Chưa phân loại”.">
        <Group>
          {q.data?.categories.map(c =>
            <Row key={c.id} title={c.name} right={
              <button className="icon-btn" aria-label="Xóa" onClick={async () => { if (await ask({title: `Xóa danh mục “${c.name}”?`, ok: 'Xóa', danger: true})) removeCategory.mutate({id: c.id}); }}><Trash2 size={16}/></button>}/>)}
        </Group>
        <form className="inline-form" onSubmit={e => { e.preventDefault(); saveCategory.mutate({name: newCategory}); }}>
          <input required maxLength={100} value={newCategory} onChange={e => setNewCategory(e.target.value)} placeholder="Tên danh mục mới"/>
          <Btn type="submit">Thêm danh mục</Btn>
        </form>
      </Panel>}
    </Async>

    <Sheet open={!!form} title={form?.id ? 'Chỉnh sửa món' : 'Thêm món mới'} onClose={() => setForm(null)}
      action={<SheetAction disabled={!form?.name.trim() || save.isPending} onClick={() => form && save.mutate(form)}>Lưu</SheetAction>}>
      {form && <>
        <Group>
          <Field label="Tên món"><input value={form.name} maxLength={160} onChange={e => set({name: e.target.value})} placeholder="VD: Cà phê muối"/></Field>
          <Field label="Giá bán (VND)"><input type="number" min={0} step={1000} value={form.price || ''} onChange={e => set({price: Number(e.target.value)})}/></Field>
          <Field label="Danh mục">
            <select value={form.category_id} onChange={e => set({category_id: Number(e.target.value)})}>
              <option value={0}>Chưa phân loại</option>
              {q.data?.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Row title="Đang kinh doanh" right={<Switch on={form.is_active} onChange={v => set({is_active: v})}/>}/>
        </Group>
        <Group title="Biểu tượng">
          <div className="emoji-grid">{ICONS.map(e => <button key={e} type="button" className={form.icon === e ? 'on' : ''} onClick={() => set({icon: e})}>{e}</button>)}</div>
        </Group>
        {form.id > 0 && <Group><Row danger title="Xóa món" onClick={onDelete}/></Group>}
      </>}
    </Sheet>
  </>;
}
