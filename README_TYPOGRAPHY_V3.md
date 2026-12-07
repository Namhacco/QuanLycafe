# CafeFlow AI — Typography V3 (full project)

## Scope
- Complete PHP + React + SQL source carried forward from Premium V2.
- `frontend/src/typography.css` is a **final override layer**, imported after `style.css` and `premium.css`.
- Be Vietnam Pro is the default for navigation, page headings, forms, product cards, tables, financial figures, reports, chat and system UI.
- Playfair Display is reserved for CafeFlow branding and the two intentionally editorial hero headings.
- Readable labels: 12px minimum target; interactive controls and data: 14px; section headings: 18–20px; page headings: 28–34px.
- Older PHP-rendered UI (`/CafeFlow_AI/`) receives a font/palette compatibility update.
- PHP APIs, data models, authentication and MySQL schema are **unchanged**.

## Installation (Windows + XAMPP)
1. Back up `C:\xampp\htdocs\CafeFlow_AI` including `.env`.
2. Extract the source files so `C:\xampp\htdocs\CafeFlow_AI\frontend` exists. Preserve your `.env` and existing database.
3. In PowerShell:

```powershell
cd "C:\xampp\htdocs\CafeFlow_AI\frontend"
npm.cmd install
npm.cmd run build
```

4. Open `http://localhost:8080/CafeFlow_AI/web/`, and hard-refresh (`Ctrl+F5`) if the old CSS is cached.

## Notes
- Font files are **not bundled**. Google Fonts is used and falls back to local system sans/Georgia offline.
- No database reset/import is necessary.
- The build and database/Apache runtime must be verified on the Windows machine.
- Premium CSS is retained as a backward compatible visual baseline; the new typography layer is where future text-scale changes belong.
