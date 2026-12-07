<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CafeFlow AI – Quản lý quán cà phê</title><link rel="stylesheet" href="assets/app.css"></head><body>
<?php if(Auth::user()): ?>
<div class="app"><aside class="sidebar"><a class="brand" href="<?=e(url())?>"><span class="brand-icon">☕</span><span><strong>CafeFlow AI</strong><small>COFFEE OPERATIONS</small></span></a>
<nav class="nav">
<?php foreach([['dashboard','▦','Tổng quan'],['pos','▣','Bán hàng POS'],['orders','▤','Hóa đơn'],['menu','◈','Thực đơn'],['inventory','▥','Nguyên liệu'],['reports','▥','Báo cáo'],['assistant','✧','Trợ lý AI'],['team','♙','Nhân sự']] as $link):
if(($link[0]==='reports'||$link[0]==='team')&&Auth::user()['role']==='cashier')continue;
if($link[0]==='team'&&Auth::user()['role']!=='admin')continue; ?>
<a class="nav-link <?=($route===$link[0]?'active':'')?>" href="<?=e(url($link[0]))?>"><span><?=$link[1]?></span> <?=$link[2]?></a><?php endforeach; ?></nav>
<div class="side-bottom"><small>Đăng nhập với quyền</small><strong><?=e(Auth::user()['full_name'])?></strong><small><?=e(strtoupper(Auth::user()['role']))?></small><form method="post" action="<?=e(url('logout'))?>"><input type="hidden" name="_csrf" value="<?=e(csrf())?>"><button type="submit" class="logout">Đăng xuất ↗</button></form></div></aside>
<main class="main"><header class="topbar"><div><strong>Quản lý vận hành</strong><span class="muted"> · Hệ thống hợp nhất</span></div><div class="top-right"><span class="pill">● Demo local</span><span><?=e(date('d/m/Y'))?></span></div></header><div class="content">
<?php if(isset($_SESSION['flash'])): $f=$_SESSION['flash'];unset($_SESSION['flash']);?><div class="alert <?=e($f['type'])?>"><?=e($f['message'])?></div><?php endif; ?>
<?php else: ?><main class="login-page"><?php endif; ?>
