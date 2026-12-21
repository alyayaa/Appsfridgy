/* Konfigurasi Supabase untuk Fridgy (Static HTML/CSS/JS)
 * Ganti URL dan key di bawah jika menggunakan proyek Supabase lain.
 */
window.FRIDGY_SUPABASE_CONFIG = {
    url: "https://pqvdeprmymtqkacepsyi.supabase.co",
    publishableKey: "sb_publishable_8iaBWJo0JHkS8biR5vI1rQ_c8CH8aGn",
    itemsTable: "fridgy_items",
    profilesTable: "fridgy_profiles"
};

window.FridgyDB = (() => {
    const cfg = window.FRIDGY_SUPABASE_CONFIG;
    let client = null;
    let state = {
        mode: "connecting", // "online" | "offline" | "no-table" | "error" | "local-only"
        message: "Menghubungkan ke Supabase…",
        lastSync: null
    };
    const listeners = new Set();

    const notify = () => {
        listeners.forEach(fn => {
            try { fn({ ...state }); } catch (e) {}
        });
    };

    const setState = (patch) => {
        state = { ...state, ...patch };
        notify();
    };

    const isConfigured = () =>
        Boolean(cfg && cfg.url && cfg.publishableKey && /^https?:\/\//.test(cfg.url));

    const init = () => {
        if (!isConfigured()) {
            setState({ mode: "local-only", message: "Mode lokal (Supabase belum dikonfigurasi)" });
            return false;
        }
        if (!window.supabase || typeof window.supabase.createClient !== "function") {
            setState({ mode: "offline", message: "Offline — memakai penyimpanan lokal" });
            return false;
        }
        if (!client) {
            try {
                client = window.supabase.createClient(cfg.url, cfg.publishableKey, {
                    auth: {
                        persistSession: false,
                        autoRefreshToken: false
                    }
                });
            } catch (e) {
                setState({ mode: "error", message: "Gagal inisialisasi Supabase" });
                return false;
            }
        }
        return true;
    };

    const classifyError = (error) => {
        if (!error) return { mode: "error", message: "Kesalahan sinkronisasi" };
        const code = String(error.code || "");
        const msg = String(error.message || "").toLowerCase();
        if (code === "42P01" || code === "PGRST205" || msg.includes("could not find the table") || msg.includes("does not exist")) {
            return { mode: "no-table", message: "Tabel Supabase belum dibuat (jalankan supabase-schema.sql)" };
        }
        if (code === "42501" || msg.includes("permission denied") || msg.includes("row-level security")) {
            return { mode: "error", message: "Akses ditolak RLS — periksa policy tabel di Supabase" };
        }
        if (msg.includes("failed to fetch") || msg.includes("networkerror") || msg.includes("load failed")) {
            return { mode: "offline", message: "Offline — tersimpan aman di perangkat" };
        }
        return { mode: "error", message: error.message || "Gagal terhubung ke Supabase" };
    };

    const ownerKey = (username) => String(username || "").trim().toLowerCase();

    const toRow = (username, item, statusText) => ({
        id: String(item.id),
        owner_username: ownerKey(username),
        name: String(item.name || "").trim(),
        icon: String(item.icon || ""),
        cat: String(item.cat || "Lainnya"),
        qty: Number(item.qty) || 1,
        unit: String(item.unit || "pcs"),
        loc: String(item.loc || "Rak kulkas"),
        buy: item.buy || null,
        exp: item.exp,
        used: Boolean(item.used),
        used_at: item.usedAt || null,
        status: statusText || (item.used ? "terpakai" : "aman"),
        notes: String(item.notes || ""),
        updated_at: item.updatedAt || new Date().toISOString()
    });

    const fromRow = (r) => ({
        id: String(r.id),
        name: r.name || "",
        icon: r.icon || "",
        cat: r.cat || "Lainnya",
        qty: Number(r.qty) || 1,
        unit: r.unit || "pcs",
        loc: r.loc || "Rak kulkas",
        buy: r.buy || "",
        exp: r.exp,
        used: Boolean(r.used || r.status === "terpakai"),
        usedAt: r.used_at || null,
        notes: r.notes || "",
        createdAt: r.created_at || null,
        updatedAt: r.updated_at || new Date().toISOString()
    });

    const fetchProfile = async (username) => {
        if (!init()) return { data: null, error: state };
        const owner = ownerKey(username);
        const { data, error } = await client
            .from(cfg.profilesTable)
            .select("*")
            .eq("username", owner)
            .maybeSingle();

        if (error) {
            setState(classifyError(error));
            return { data: null, error };
        }
        return { data, error: null };
    };

    const saveProfile = async (username, profile) => {
        if (!init()) return { error: state };
        const owner = ownerKey(username);
        const payload = {
            username: owner,
            display_name: String(username || owner).trim(),
            avatar: profile.avatar || null,
            warn_days: Number(profile.warn) || 3,
            notif_enabled: profile.notif !== false,
            updated_at: new Date().toISOString()
        };
        const { error } = await client
            .from(cfg.profilesTable)
            .upsert(payload, { onConflict: "username" });

        if (error) {
            setState(classifyError(error));
            return { error };
        }
        return { error: null };
    };

    const fetchItems = async (username) => {
        if (!init()) return { data: null, error: state };
        setState({ mode: "connecting", message: "Menyinkronkan dengan Supabase…" });
        const owner = ownerKey(username);
        const { data, error } = await client
            .from(cfg.itemsTable)
            .select("*")
            .eq("owner_username", owner)
            .order("exp", { ascending: true });

        if (error) {
            setState(classifyError(error));
            return { data: null, error };
        }
        setState({
            mode: "online",
            message: "Terhubung ke Supabase",
            lastSync: new Date().toISOString()
        });
        return { data: (data || []).map(fromRow), error: null };
    };

    const upsertItems = async (username, items, statusFn) => {
        if (!init()) return { error: state };
        if (!items || !items.length) return { error: null };
        const rows = items.map(item => toRow(username, item, statusFn ? statusFn(item) : undefined));
        const { error } = await client
            .from(cfg.itemsTable)
            .upsert(rows, { onConflict: "id" });

        if (error) {
            setState(classifyError(error));
            return { error };
        }
        setState({
            mode: "online",
            message: "Terhubung ke Supabase",
            lastSync: new Date().toISOString()
        });
        return { error: null };
    };

    const deleteItems = async (username, ids) => {
        if (!init()) return { error: state };
        const cleanIds = (ids || []).map(String).filter(Boolean);
        if (!cleanIds.length) return { error: null };
        const owner = ownerKey(username);
        const { error } = await client
            .from(cfg.itemsTable)
            .delete()
            .eq("owner_username", owner)
            .in("id", cleanIds);

        if (error) {
            setState(classifyError(error));
            return { error };
        }
        setState({
            mode: "online",
            message: "Terhubung ke Supabase",
            lastSync: new Date().toISOString()
        });
        return { error: null };
    };

    return {
        init,
        isConfigured,
        getStatus: () => ({ ...state }),
        onStatus: (fn) => {
            listeners.add(fn);
            fn({ ...state });
            return () => listeners.delete(fn);
        },
        fetchProfile,
        saveProfile,
        fetchItems,
        upsertItems,
        deleteItems
    };
})();
