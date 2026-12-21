// Both POS screens use the same stock snapshot. Checkout rechecks locked rows.
globalThis.cartStock = function (limits, cart) {
    const used = new Map()
    for (const [id, qty] of Object.entries(cart)) {
        for (const [pool, share] of limits[id] || []) {
            used.set(pool, (used.get(pool) || 0) + share * qty)
        }
    }
    const exceeds = amount => amount > 1 + 1e-12
    return {
        invalid: [...used.values()].some(exceeds) ||
            Object.keys(cart).some(id => cart[id] > 0 && !limits[id]?.length),
        reason(id) {
            const recipe = limits[id]
            if (!recipe?.length) return 'Chưa có công thức'
            if (recipe.some(([, share]) => exceeds(share))) return 'Không đủ nguyên liệu'
            if (recipe.some(([pool, share]) => exceeds((used.get(pool) || 0) + share)))
                return 'Đã đạt giới hạn kho'
            return ''
        }
    }
}
