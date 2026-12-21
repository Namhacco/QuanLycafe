<?php
declare(strict_types=1);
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
        if($table==='users')return $this->db->query('SELECT id,username,full_name,role,is_active,created_at FROM users ORDER BY id')->fetchAll();
        return $this->db->query('SELECT * FROM categories ORDER BY name')->fetchAll();
    }
    public function dashboard():array {
        $a=$this->db->query("SELECT COUNT(*) orders,COALESCE(SUM(total),0) revenue FROM orders WHERE status='paid' AND DATE(created_at)=CURDATE()")->fetch();
        $a['low_stock']=$this->db->query('SELECT COUNT(*) FROM ingredients WHERE stock_qty<=min_qty')->fetchColumn();
        $a['menu_count']=$this->db->query('SELECT COUNT(*) FROM menu_items WHERE is_active=1')->fetchColumn();
        $a['recent']=$this->db->query('SELECT o.id,o.order_code,o.total,o.status,o.payment_method,o.created_at,u.full_name FROM orders o LEFT JOIN users u ON u.id=o.created_by ORDER BY o.id DESC LIMIT 8')->fetchAll();
        return $a;
    }
    public function upsertMenu(array $v):void {
        $name=trim((string)$v['name']);if($name===''||strlen($name)>480) throw new DomainException('Tên món phải có 1–160 ký tự.');
        $price=(float)$v['price'];if($price<0||!is_finite($price))throw new DomainException('Giá món không hợp lệ.');
        $category=(int)$v['category_id'];$id=(int)($v['id']??0);$active=(int)($v['is_active']??1);
        if($id){$s=$this->db->prepare('UPDATE menu_items SET name=?,category_id=?,price=?,is_active=? WHERE id=?');$s->execute([$name,$category?:null,$price,$active,$id]);}
        else {$s=$this->db->prepare('INSERT INTO menu_items(name,category_id,price,is_active) VALUES(?,?,?,?)');$s->execute([$name,$category?:null,$price,$active]);}
    }
    public function upsertIngredient(array $v):void {
        $name=trim((string)$v['name']);$unit=trim((string)$v['unit']);if($name===''||$unit==='')throw new DomainException('Tên và đơn vị là bắt buộc.');
        if(strlen($name)>480||strlen($unit)>60)throw new DomainException('Tên hoặc đơn vị quá dài.');
        $stock=(float)$v['stock_qty'];$min=(float)$v['min_qty'];$cost=(float)$v['unit_cost'];
        if(min($stock,$min,$cost)<0)throw new DomainException('Số lượng/chi phí không được âm.');
        $id=(int)($v['id']??0);
        if($id){$s=$this->db->prepare('UPDATE ingredients SET name=?,unit=?,min_qty=?,unit_cost=? WHERE id=?');$s->execute([$name,$unit,$min,$cost,$id]);}
        else {$s=$this->db->prepare('INSERT INTO ingredients(name,unit,stock_qty,min_qty,unit_cost) VALUES(?,?,?,?,?)');$s->execute([$name,$unit,$stock,$min,$cost]);}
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
    public function createOrder(array $cart,string $method,int $userId,string $note=''):int {
        if(!in_array($method,['cash','transfer','sandbox'],true))throw new DomainException('Phương thức thanh toán không hợp lệ.');
        $counts=[];
        foreach($cart as $line){$id=filter_var($line['id']??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);$qty=filter_var($line['qty']??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>1,'max_range'=>200]]);
            if(!$id||!$qty)throw new DomainException('Món hoặc số lượng không hợp lệ.');$counts[(int)$id]=($counts[(int)$id]??0)+(int)$qty;}
        if(!$counts||count($counts)>50)throw new DomainException('Chọn ít nhất một món, tối đa 50 loại.');
        foreach($counts as $quantity)if($quantity>200)throw new DomainException('Số lượng mỗi món tối đa 200.');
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
            $lock=$this->db->prepare('SELECT id,name,stock_qty,unit_cost FROM ingredients WHERE id=? FOR UPDATE');$stock=[];
            foreach($need as $id=>$required){$lock->execute([$id]);$i=$lock->fetch();if(!$i)throw new DomainException('Nguyên liệu không tồn tại: '.$id);
                if((float)$i['stock_qty']+0.000001<$required)throw new DomainException('Không đủ '.$i['name'].': cần '.$required.', hiện có '.$i['stock_qty']);$stock[$id]=$i;}
            $total=0;$cost=0;foreach($counts as $id=>$qty)$total+=(float)$menu[$id]['price']*$qty;
            foreach($need as $id=>$required)$cost+=$required*(float)$stock[$id]['unit_cost'];
            $code='CF'.date('ymdHis').strtoupper(bin2hex(random_bytes(3)));
            $s=$this->db->prepare("INSERT INTO orders(order_code,total,estimated_cost,payment_method,status,note,created_by) VALUES(?,?,?,?,'paid',?,?)");$s->execute([$code,$total,$cost,$method,substr($note,0,500),$userId]);$orderId=(int)$this->db->lastInsertId();
            $line=$this->db->prepare('INSERT INTO order_items(order_id,menu_item_id,item_name,quantity,unit_price,line_total) VALUES(?,?,?,?,?,?)');
            foreach($counts as $id=>$qty){$m=$menu[$id];$line->execute([$orderId,$id,$m['name'],$qty,$m['price'],(float)$m['price']*$qty]);}
            $sub=$this->db->prepare('UPDATE ingredients SET stock_qty=stock_qty-? WHERE id=?');
            $move=$this->db->prepare("INSERT INTO inventory_movements(ingredient_id,change_qty,movement_type,order_id,note,created_by) VALUES(? ,? ,'sale',?,'Xuất theo hóa đơn',?)");
            foreach($need as $id=>$required){$sub->execute([$required,$id]);$move->execute([$id,-$required,$orderId,$userId]);}
            $this->db->commit();return $orderId;
        }catch(Throwable $e){$this->db->rollBack();throw $e;}
    }
    public function order(int $id):array {
        $s=$this->db->prepare('SELECT o.*,u.full_name FROM orders o LEFT JOIN users u ON u.id=o.created_by WHERE o.id=?');$s->execute([$id]);$o=$s->fetch();if(!$o)throw new DomainException('Không tìm thấy hóa đơn.');
        $s=$this->db->prepare('SELECT * FROM order_items WHERE order_id=?');$s->execute([$id]);$o['items']=$s->fetchAll();return $o;
    }
    public function orders():array{return $this->db->query('SELECT o.id,o.order_code,o.created_at,o.total,o.estimated_cost,o.payment_method,o.status,u.full_name FROM orders o LEFT JOIN users u ON u.id=o.created_by ORDER BY o.id DESC LIMIT 100')->fetchAll();}
    public function report(string $from,string $to):array {
        $s=$this->db->prepare("SELECT DATE(created_at) day,COUNT(*) orders,SUM(total) revenue,SUM(estimated_cost) cost, SUM(total-estimated_cost) gross_profit FROM orders WHERE status='paid' AND DATE(created_at) BETWEEN ? AND ? GROUP BY DATE(created_at) ORDER BY day DESC");$s->execute([$from,$to]);return $s->fetchAll();
    }
    public function assistant(string $message):string {
        $msg=strtolower(trim($message));if($msg==='')return 'Hãy nhập câu hỏi về doanh thu, tồn kho hoặc món đang bán.';
        if(preg_match('/(doanh thu|bán được|bán hôm nay)/u',$msg)){$a=$this->dashboard();return 'Hôm nay có '.$a['orders'].' hóa đơn đã thanh toán; doanh thu '.money($a['revenue']).'. Đây là doanh thu, chưa trừ các khoản chi phí vận hành.';}
        if(preg_match('/(tồn kho|nguyên liệu|sắp hết|hết hàng)/u',$msg)){$s=$this->db->query('SELECT name,stock_qty,unit FROM ingredients WHERE stock_qty<=min_qty ORDER BY stock_qty LIMIT 8');$items=$s->fetchAll();return $items?'Nguyên liệu cần bổ sung: '.implode('; ',array_map(fn($x)=>$x['name'].' ('.(float)$x['stock_qty'].' '.$x['unit'].')',$items)).'.':'Hiện không có nguyên liệu nào dưới ngưỡng cảnh báo.';}
        if(preg_match('/(món|menu|thực đơn|giá)/u',$msg)){$s=$this->db->query('SELECT name,price FROM menu_items WHERE is_active=1 ORDER BY name LIMIT 10');$a=$s->fetchAll();return $a?'Món đang bán: '.implode('; ',array_map(fn($x)=>$x['name'].' '.money($x['price']),$a)).'.':'Chưa có món đang bán.';}
        if(preg_match('/(lãi|lợi nhuận)/u',$msg)){$s=$this->db->query("SELECT COALESCE(SUM(total-estimated_cost),0) p FROM orders WHERE status='paid' AND DATE(created_at)=CURDATE()");return 'Lãi gộp ước tính hôm nay: '.money($s->fetchColumn()).'. Chưa gồm thuê mặt bằng, lương, điện nước và chi phí khác.';}
        return 'CafeFlow AI Demo hỗ trợ các câu hỏi: “Doanh thu hôm nay?”, “Nguyên liệu sắp hết?”, “Menu đang bán?”, “Lãi gộp hôm nay?”. Dữ liệu lấy trực tiếp từ cơ sở dữ liệu; không gọi API mất phí.';
    }
}
