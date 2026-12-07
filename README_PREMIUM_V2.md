# CafeFlow AI — Premium UI v2 (full source)

This package includes the **entire React frontend + PHP backend + database SQL**, not only a design patch.

## What's new
- Unified espresso / warm-cream / amber visual design tokens across app shell, forms, tables, POS and reporting.
- Premium login layout, more distinctive sidebar, topbar, cards, micro-interactions.
- Dashboard welcome hero, real-data KPI summary and charts preserved.
- POS workflow banner, more polished product cards, clearer checkout and responsive cart.
- `PageTitle.title` TypeScript bug fixed (`ReactNode`).
- Accessibility: keyboard skip navigation, search control label, POS add item labels, nav label.
- All PHP APIs, transaction behavior, and MySQL database untouched by this styling release.

## Install (Windows/XAMPP)
1. **Back up** your existing `C:\xampp\htdocs\CafeFlow_AI` directory and `.env`.
2. Extract this archive and place its **contents** in `C:\xampp\htdocs\CafeFlow_AI`. Never create an extra nested `CafeFlow_AI_Premium_Full_Project` level.
3. Restore your actual `.env` if needed. **Do not re-import existing databases**; SQL files are for a fresh install.
4. In PowerShell:
   ```powershell
   cd "C:\xampp\htdocs\CafeFlow_AI\frontend"
   npm.cmd install
   npm.cmd run build
   ```
5. Start Apache/MySQL. Open `http://localhost:8080/CafeFlow_AI/web/`.
6. If you haven't created an admin, see `README_REACT.md` and `scripts/create_admin.php`.

## Architectural note
The new design is applied with `frontend/src/premium.css` imported after `style.css`; legacy styling is retained as a compatibility baseline. This allows future changes to be made in one clear UI layer. No fictitious data is introduced.

## Known limits
- Real MySQL and Apache execution requires testing on the user's XAMPP machine.
- Demo assistant is rule-based; bank-transfer confirmation remains manual.
- Existing settings screen is informational; does not yet persist shop configuration.
- No new product photo upload feature is invented in this UI release. Product artwork is CSS only and works offline.
