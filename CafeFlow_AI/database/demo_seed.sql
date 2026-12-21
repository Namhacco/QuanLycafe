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

-- v2 demo: thêm món, biểu tượng và công thức (idempotent)
INSERT INTO ingredients(name,unit,stock_qty,min_qty,unit_cost) VALUES ('Đào ngâm','g',3000,400,90),('Bánh croissant','cái',40,8,12000),('Bột cacao','g',2000,300,180)
ON DUPLICATE KEY UPDATE name=VALUES(name);
INSERT INTO menu_items(name,category_id,price,is_active) SELECT 'Espresso',id,32000,1 FROM categories WHERE name='Cà phê' AND NOT EXISTS(SELECT 1 FROM menu_items WHERE name='Espresso');
INSERT INTO menu_items(name,category_id,price,is_active) SELECT 'Latte',id,45000,1 FROM categories WHERE name='Cà phê' AND NOT EXISTS(SELECT 1 FROM menu_items WHERE name='Latte');
INSERT INTO menu_items(name,category_id,price,is_active) SELECT 'Trà đào',id,42000,1 FROM categories WHERE name='Trà' AND NOT EXISTS(SELECT 1 FROM menu_items WHERE name='Trà đào');
INSERT INTO menu_items(name,category_id,price,is_active) SELECT 'Cacao nóng',id,39000,1 FROM categories WHERE name='Trà' AND NOT EXISTS(SELECT 1 FROM menu_items WHERE name='Cacao nóng');
INSERT INTO menu_items(name,category_id,price,is_active) SELECT 'Bánh croissant',id,35000,1 FROM categories WHERE name='Đồ ăn nhẹ' AND NOT EXISTS(SELECT 1 FROM menu_items WHERE name='Bánh croissant');
UPDATE menu_items SET icon=CASE name WHEN 'Cà phê sữa' THEN '☕' WHEN 'Bạc xỉu' THEN '🥛' WHEN 'Trà sữa' THEN '🧋' WHEN 'Espresso' THEN '☕' WHEN 'Latte' THEN '🍵' WHEN 'Trà đào' THEN '🍑' WHEN 'Cacao nóng' THEN '🍫' WHEN 'Bánh croissant' THEN '🥐' ELSE icon END WHERE icon IS NULL;
INSERT INTO recipes(menu_item_id,ingredient_id,quantity) SELECT m.id,i.id,r.q FROM (
 SELECT 'Espresso' m,'Cà phê hạt' i,18 q UNION ALL SELECT 'Latte','Cà phê hạt',18 UNION ALL SELECT 'Latte','Sữa tươi',150
 UNION ALL SELECT 'Trà đào','Trà đen',10 UNION ALL SELECT 'Trà đào','Đào ngâm',40 UNION ALL SELECT 'Trà đào','Đường',15
 UNION ALL SELECT 'Cacao nóng','Bột cacao',25 UNION ALL SELECT 'Cacao nóng','Sữa tươi',120 UNION ALL SELECT 'Bánh croissant','Bánh croissant',1
) r JOIN menu_items m ON m.name=r.m JOIN ingredients i ON i.name=r.i ON DUPLICATE KEY UPDATE quantity=VALUES(quantity);
