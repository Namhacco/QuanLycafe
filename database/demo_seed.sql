USE cafeflow_ai;
INSERT INTO ingredients(name,unit,stock_qty,min_qty,unit_cost) VALUES
 ('Cà phê hạt','g',10000,1500,250),('Sữa đặc','ml',7000,1000,60),('Sữa tươi','ml',10000,1500,35),('Trà đen','g',4000,500,110),('Đường','g',5000,700,20)
ON DUPLICATE KEY UPDATE name=VALUES(name);
INSERT INTO menu_items(name,category_id,price,is_active)
SELECT 'Cà phê sữa',id,29000,1 FROM categories WHERE name='Cà phê' AND NOT EXISTS(SELECT 1 FROM menu_items WHERE name='Cà phê sữa');
INSERT INTO menu_items(name,category_id,price,is_active)
SELECT 'Bạc xỉu',id,35000,1 FROM categories WHERE name='Cà phê' AND NOT EXISTS(SELECT 1 FROM menu_items WHERE name='Bạc xỉu');
INSERT INTO menu_items(name,category_id,price,is_active)
SELECT 'Trà sữa',id,39000,1 FROM categories WHERE name='Trà' AND NOT EXISTS(SELECT 1 FROM menu_items WHERE name='Trà sữa');
INSERT INTO recipes(menu_item_id,ingredient_id,quantity)
SELECT m.id,i.id,20 FROM menu_items m JOIN ingredients i ON i.name='Cà phê hạt' WHERE m.name='Cà phê sữa' ON DUPLICATE KEY UPDATE quantity=VALUES(quantity);
INSERT INTO recipes(menu_item_id,ingredient_id,quantity)
SELECT m.id,i.id,35 FROM menu_items m JOIN ingredients i ON i.name='Sữa đặc' WHERE m.name='Cà phê sữa' ON DUPLICATE KEY UPDATE quantity=VALUES(quantity);
INSERT INTO recipes(menu_item_id,ingredient_id,quantity)
SELECT m.id,i.id,10 FROM menu_items m JOIN ingredients i ON i.name='Cà phê hạt' WHERE m.name='Bạc xỉu' ON DUPLICATE KEY UPDATE quantity=VALUES(quantity);
INSERT INTO recipes(menu_item_id,ingredient_id,quantity)
SELECT m.id,i.id,120 FROM menu_items m JOIN ingredients i ON i.name='Sữa tươi' WHERE m.name='Bạc xỉu' ON DUPLICATE KEY UPDATE quantity=VALUES(quantity);
INSERT INTO recipes(menu_item_id,ingredient_id,quantity)
SELECT m.id,i.id,15 FROM menu_items m JOIN ingredients i ON i.name='Trà đen' WHERE m.name='Trà sữa' ON DUPLICATE KEY UPDATE quantity=VALUES(quantity);
INSERT INTO recipes(menu_item_id,ingredient_id,quantity)
SELECT m.id,i.id,100 FROM menu_items m JOIN ingredients i ON i.name='Sữa tươi' WHERE m.name='Trà sữa' ON DUPLICATE KEY UPDATE quantity=VALUES(quantity);
