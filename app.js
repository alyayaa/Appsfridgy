(() => {
const SUPABASE_URL = "https://luxzihfthhyhtrjtsrip.supabase.co";
const SUPABASE_KEY = "sb_publishable_pul4dSx7MJoThxO3okJoVg_DfhLQTjK";

const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let status = {
    mode: "connecting",
    message: "Menyiapkan koneksi Supabase…",
    lastSync: null
};
const listeners = new Set();

const setStatus = (patch) => {
    status = { ...status, ...patch };
    listeners.forEach((fn) => fn(status));
};

window.FridgyDB = {
    getStatus: () => status,
    onStatus: (fn) => {
    listeners.add(fn);
    fn(status);
    },

    async fetchItems(user) {
    const { data, error } = await client
        .from("fridgy_items")
        .select("*")
        .eq("username", user);

    if (error) {
        setStatus({
        mode: error.code === "42P01" ? "no-table" : "error",
        message: error.message
        });
        return { data: null, error };
    }

    setStatus({
        mode: "online",
        message: "Terhubung ke Supabase",
        lastSync: new Date().toISOString()
    });
    return { data, error: null };
    },

    async upsertItems(user, items, statusLabel) {
    const rows = items.map((i) => ({
        id: String(i.id),
        username: user,
        name: i.name,
        icon: i.icon || "",
        cat: i.cat,
        qty: i.qty,
        unit: i.unit,
        loc: i.loc,
        buy: i.buy || "",
        exp: i.exp,
        status: statusLabel ? statusLabel(i) : "aman",
        used: Boolean(i.used),
        used_at: i.usedAt || null,
        notes: i.notes || "",
        created_at: i.createdAt || new Date().toISOString(),
        updated_at: i.updatedAt || new Date().toISOString()
      }));

      const { error } = await client
        .from("fridgy_items")
        .upsert(rows, { onConflict: "id" });

      if (error) {
        setStatus({ mode: "error", message: error.message });
        return { error };
      }
      setStatus({
        mode: "online",
        message: "Terhubung ke Supabase",
        lastSync: new Date().toISOString()
      });
      return { error: null };
    },

    async deleteItems(user, ids) {
      const { error } = await client
        .from("fridgy_items")
        .delete()
        .eq("username", user)
        .in("id", ids);

      if (error) setStatus({ mode: "error", message: error.message });
      return { error };
    },

    async fetchProfile(user) {
      const { data, error } = await client
        .from("fridgy_profiles")
        .select("*")
        .eq("username", user)
        .maybeSingle();

      return { data, error };
    },

    async saveProfile(user, { avatar, warn, notif }) {
      const { error } = await client.from("fridgy_profiles").upsert(
        {
          username: user,
          avatar: avatar || null,
          warn_days: Number(warn) || 3,
          notif_enabled: Boolean(notif),
          updated_at: new Date().toISOString()
        },
        { onConflict: "username" }
      );
      return { error };
    }
  };
})();

const $ = s => document.querySelector(s),
    esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[c]));

const CATS = {
    "Sayuran": "🥬",
    "Buah": "🍎",
    "Daging & Protein": "🍗",
    "Susu & olahan": "🥛",
    "Frozen": "🧊",
    "Bumbu": "🧂",
    "Minuman": "🧃",
    "Lainnya": "🍱"
};

/* Preset umur simpan otomatis (hari) berdasarkan kategori */
const SHELF_LIFE = {
    "Sayuran": 5,
    "Buah": 7,
    "Daging & Protein": 3,
    "Susu & olahan": 7,
    "Frozen": 90,
    "Bumbu": 180,
    "Minuman": 30,
    "Lainnya": 14
};

const CAT_ALIAS = {
    "Protein": "Daging & Protein",
    "Daging": "Daging & Protein",
    "Sayur": "Sayuran",
    "Susu": "Susu & olahan"
};

const LOC_ALIAS = {
    "Kulkas": "Rak kulkas"
};

const UNITS = ["pcs", "butir", "wadah", "kg", "g", "liter", "ml", "ikat", "pack", "botol", "kaleng"],
    LOCS = ["Rak kulkas", "Freezer", "Pintu kulkas", "Chiller / Laci"],
    DAY = 864e5;

/* Helper tanggal zona waktu lokal (bebas bug UTC offset) */
const today = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
};

const parseLocalDate = str => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(str || "").trim());
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null;
    d.setHours(0, 0, 0, 0);
    return d;
};

const fmt = d =>
    d.getFullYear() + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");

const plus = (n, baseStr) => {
    const base = baseStr ? parseLocalDate(baseStr) : null;
    const d = base ? new Date(base.getTime()) : today();
    d.setDate(d.getDate() + Number(n || 0));
    return fmt(d);
};

const fmtShortDate = dStr => {
    const d = parseLocalDate(dStr);
    if (!d) return "-";
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
};

const genId = () => Date.now() + "-" + Math.random().toString(36).slice(2, 7);

const normalizeCat = c => CATS[c] ? c : (CAT_ALIAS[c] || "Lainnya");
const normalizeLoc = l => LOCS.includes(l) ? l : (LOC_ALIAS[l] || "Rak kulkas");

const normalizeItem = raw => {
    if (!raw || !raw.name) return null;
    const exp = parseLocalDate(raw.exp) ? fmt(parseLocalDate(raw.exp)) : plus(7);
    const buy = raw.buy && parseLocalDate(raw.buy) ? fmt(parseLocalDate(raw.buy)) : "";
    const qtyNum = Number(raw.qty);
    return {
        id: String(raw.id || genId()),
        name: String(raw.name).trim(),
        icon: String(raw.icon || ""),
        cat: normalizeCat(raw.cat),
        qty: qtyNum > 0 ? qtyNum : 1,
        unit: UNITS.includes(raw.unit) ? raw.unit : "pcs",
        loc: normalizeLoc(raw.loc),
        buy,
        exp,
        used: Boolean(raw.used || raw.status === "terpakai"),
        usedAt: raw.usedAt || raw.used_at || null,
        notes: String(raw.notes || ""),
        createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
        updatedAt: raw.updatedAt || raw.updated_at || new Date().toISOString()
    };
};

/* State & Penyimpanan lokal (per username) */
let user = null;
const keyOf = () => "fridgy4:" + String(user || "").toLowerCase();
const fresh = () => ({ items: [], warn: 3, notif: true, pendingDeletes: [], lastNotifDate: "" });

const load = () => {
    try {
        const d = JSON.parse(localStorage.getItem(keyOf()));
        if (d && Array.isArray(d.items)) {
            return {
                ...fresh(),
                ...d,
                warn: Number(d.warn) || 3,
                notif: d.notif !== false,
                pendingDeletes: Array.isArray(d.pendingDeletes) ? d.pendingDeletes.map(String) : [],
                items: d.items.map(normalizeItem).filter(Boolean)
            };
        }
    } catch (e) {}
    return fresh();
};

let S = fresh();

const saveLocal = () => {
    if (!user) return;
    try {
        localStorage.setItem(keyOf(), JSON.stringify(S));
    } catch (e) {}
};

/* Kalkulasi sisa hari & status warna:
 * merah (bad)   : <= 0 hari (kedaluwarsa atau hari ini)
 * kuning (soon) : 1 .. S.warn hari (default 1–3 hari)
 * hijau (ok)    : > S.warn hari
 * terpakai      : item sudah digunakan
 */
const left = i => {
    const d = parseLocalDate(i.exp);
    if (!d) return 9999;
    return Math.round((d - today()) / DAY);
};

const st = i => {
    if (i.used) return "used";
    const l = left(i);
    return l <= 0 ? "bad" : l <= S.warn ? "soon" : "ok";
};

const statusLabel = i => {
    const s = st(i);
    if (s === "used") return "terpakai";
    if (s === "bad") return "kedaluwarsa";
    if (s === "soon") return "segera habis";
    return "aman";
};

const lbl = i => {
    if (i.used) return "Terpakai";
    const l = left(i);
    return l < 0
        ? "Lewat " + (-l) + " hari"
        : l === 0
            ? "Hari ini"
            : l + " hari lagi";
};

const activeItems = () => S.items.filter(i => !i.used);
const sorted = a => [...a].sort((x, y) => {
    if (x.used !== y.used) return x.used ? 1 : -1;
    return left(x) - left(y) || x.name.localeCompare(y.name, "id");
});

const EMOJIS = [
    "🥬", "🥦", "🥕", "🍅", "🌽", "🥒", "🧄",
    "🍎", "🍌", "🍉", "🍇", "🍓", "🍊", "🍐",
    "🥩", "🍗", "🐟", "🦐", "🥚", "🧀", "🥛",
    "🧊", "🍦", "🥟", "🍟", "🍞", "🍚", "🍝",
    "🧂", "🌶️", "🫙", "🥫", "🧃", "☕", "🍱"
];

const pic = s => {
    const a = typeof Intl.Segmenter === "function"
        ? [...new Intl.Segmenter().segment(s || "")].map(x => x.segment)
        : [...(s || "")];
    return a.find(g => /\p{Extended_Pictographic}/u.test(g)) || "";
};

let tab = "home",
    q = "",
    cat = "Semua",
    locFilter = "Semua",
    statusFilter = "aktif", // "aktif" | "semua" | "soon" | "bad" | "ok" | "used"
    sortBy = "exp-asc", // "exp-asc" | "exp-desc" | "newest" | "name-asc"
    edit = null,
    expManual = false,
    syncing = false,
    tt;

const picked = new Set();

/* Sinkronisasi Supabase */
const syncModeLabel = mode => ({
    online: "Supabase",
    connecting: "Sinkron…",
    offline: "Lokal",
    "local-only": "Lokal",
    "no-table": "Setup SQL",
    error: "Error DB"
}[mode] || "Lokal");

function updateSyncUI(info) {
    const pill = $("#sync-pill"),
        label = $("#sync-label");
    if (pill && label) {
        pill.dataset.mode = info.mode;
        label.textContent = syncModeLabel(info.mode);
        pill.title = info.message || "";
    }
    const card = $("#sync-status-box");
    if (card) {
        card.innerHTML = renderSyncCardBody(info);
    }
}

if (window.FridgyDB) {
    window.FridgyDB.onStatus(updateSyncUI);
}

const fmtTime = iso => {
    if (!iso) return "Belum pernah";
    try {
        return new Date(iso).toLocaleString("id-ID", {
            day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
        });
    } catch (e) {
        return "-";
    }
};

function renderSyncCardBody(info) {
    const badgeCls = info.mode === "online" ? "ok"
        : info.mode === "connecting" ? "soon"
        : (info.mode === "error" || info.mode === "no-table") ? "bad"
        : "used";
    return `
        <div class="sync-card-head">
            <b>Database Supabase</b>
            <span class="badge ${badgeCls}">${esc(syncModeLabel(info.mode))}</span>
        </div>
        <p class="sync-meta">
            ${esc(info.message || "")}<br>
            Ruang akun: <b>${esc(user || "-")}</b> · Sinkron terakhir: ${esc(fmtTime(info.lastSync))}
        </p>
        ${info.mode === "no-table" ? `
            <div class="sync-hint">
                Jalankan file <code>supabase-schema.sql</code> di <b>Supabase Dashboard → SQL Editor</b> untuk mengaktifkan tabel <code>fridgy_items</code> dan <code>fridgy_profiles</code>. Sementara itu data tetap aman di perangkat.
            </div>` : ""}
        <button type="button" class="btn sec" id="sync-now"${syncing ? " disabled" : ""}>${syncing ? "Menyinkronkan…" : "Sinkronkan sekarang"}</button>`;
}

async function pushProfile() {
    if (!user || !window.FridgyDB) return;
    let av = null;
    try { av = localStorage.getItem("fridgy_avatar:" + user); } catch (e) {}
    await window.FridgyDB.saveProfile(user, { avatar: av, warn: S.warn, notif: S.notif });
}

async function syncWithCloud(showFeedback = false) {
    if (!user || !window.FridgyDB || syncing) return;
    syncing = true;
    updateSyncUI({ ...window.FridgyDB.getStatus(), mode: "connecting", message: "Menyinkronkan dengan Supabase…" });

    try {
        // 1. Proses antrean hapus offline terlebih dahulu
        if (S.pendingDeletes.length) {
            const delRes = await window.FridgyDB.deleteItems(user, S.pendingDeletes);
            if (!delRes.error) {
                S.pendingDeletes = [];
                saveLocal();
            } else {
                if (showFeedback) toast(window.FridgyDB.getStatus().message);
                return;
            }
        }

        // 2. Ambil data terbaru dari cloud
        const { data: cloudItems, error } = await window.FridgyDB.fetchItems(user);
        if (error) {
            if (showFeedback) toast(window.FridgyDB.getStatus().message);
            return;
        }

        // 3. Gabungkan cloud + lokal berdasarkan updatedAt
        const map = new Map();
        const toPush = [];
        for (const c of (cloudItems || [])) {
            const norm = normalizeItem(c);
            if (norm) map.set(norm.id, norm);
        }

        for (const locItem of S.items) {
            const c = map.get(locItem.id);
            if (!c) {
                map.set(locItem.id, locItem);
                toPush.push(locItem);
            } else {
                const lt = Date.parse(locItem.updatedAt || 0) || 0;
                const ct = Date.parse(c.updatedAt || 0) || 0;
                if (lt > ct) {
                    map.set(locItem.id, locItem);
                    toPush.push(locItem);
                }
            }
        }

        S.items = [...map.values()];
        saveLocal();

        // 4. Unggah item lokal baru / lebih baru ke cloud
        if (toPush.length) {
            await window.FridgyDB.upsertItems(user, toPush, statusLabel);
        }

        // 5. Sinkronkan profil & pengaturan
        const prof = await window.FridgyDB.fetchProfile(user);
        if (!prof.error && prof.data) {
            if (prof.data.warn_days) S.warn = Number(prof.data.warn_days) || S.warn;
            if (typeof prof.data.notif_enabled === "boolean") S.notif = prof.data.notif_enabled;
            if (prof.data.avatar) {
                try {
                    if (!localStorage.getItem("fridgy_avatar:" + user)) {
                        localStorage.setItem("fridgy_avatar:" + user, prof.data.avatar);
                        if (window.FridgyAppRefreshAvatar) window.FridgyAppRefreshAvatar();
                    }
                } catch (e) {}
            }
            saveLocal();
        } else if (!prof.error) {
            await pushProfile();
        }

        render();
        checkDailyNotification();
        if (showFeedback) toast("Sinkronisasi Supabase berhasil (" + S.items.length + " bahan)");
    } finally {
        syncing = false;
        if (window.FridgyDB) updateSyncUI(window.FridgyDB.getStatus());
    }
}

async function upsertCloud(items) {
    if (!user || !window.FridgyDB || !items.length) return;
    await window.FridgyDB.upsertItems(user, items, statusLabel);
}

async function deleteCloud(ids) {
    if (!user || !window.FridgyDB || !ids.length) return;
    const strIds = ids.map(String);
    const { error } = await window.FridgyDB.deleteItems(user, strIds);
    if (error) {
        S.pendingDeletes = [...new Set([...S.pendingDeletes, ...strIds])];
        saveLocal();
    }
}

/* Notifikasi Browser / PWA */
const notifPerm = () => ("Notification" in window ? Notification.permission : "unsupported");

async function sendSystemNotification(title, body) {
    if (!("Notification" in window) || Notification.permission !== "granted") {
        toast("🔔 " + body);
        return false;
    }
    try {
        if ("serviceWorker" in navigator) {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg && reg.showNotification) {
                await reg.showNotification(title, {
                    body,
                    icon: "./logofridgy.png",
                    badge: "./logofridgy.png",
                    tag: "fridgy-expiry"
                });
                return true;
            }
        }
        new Notification(title, { body, icon: "./logofridgy.png" });
        return true;
    } catch (e) {
        toast("🔔 " + body);
        return false;
    }
}

function checkDailyNotification() {
    if (!user || !S.notif || notifPerm() !== "granted") return;
    const tKey = fmt(today());
    if (S.lastNotifDate === tKey) return;
    const urgent = sorted(activeItems()).filter(i => left(i) <= S.warn);
    if (!urgent.length) return;
    S.lastNotifDate = tKey;
    saveLocal();
    const expiredCount = urgent.filter(i => left(i) <= 0).length;
    const soonCount = urgent.length - expiredCount;
    const parts = [];
    if (expiredCount) parts.push(expiredCount + " kedaluwarsa/hari ini");
    if (soonCount) parts.push(soonCount + " segera habis");
    sendSystemNotification("Pengingat Fridgy", parts.join(", ") + ". Terdekat: " + urgent[0].name + " (" + lbl(urgent[0]) + ").");
}

/* Filter, Pencarian, dan Pengurutan */
const visible = () => {
    const query = q.trim().toLowerCase();
    const filtered = S.items.filter(i => {
        if (cat !== "Semua" && i.cat !== cat) return false;
        if (locFilter !== "Semua" && i.loc !== locFilter) return false;
        const s = st(i);
        if (statusFilter === "aktif" && s === "used") return false;
        if (statusFilter !== "aktif" && statusFilter !== "semua" && s !== statusFilter) return false;
        if (query) {
            const hay = (i.name + " " + i.cat + " " + i.loc + " " + (i.notes || "")).toLowerCase();
            if (!hay.includes(query)) return false;
        }
        return true;
    });

    return filtered.sort((x, y) => {
        if (sortBy === "exp-desc") return left(y) - left(x) || x.name.localeCompare(y.name, "id");
        if (sortBy === "name-asc") return x.name.localeCompare(y.name, "id");
        if (sortBy === "newest") {
            return (Date.parse(y.createdAt || y.updatedAt || 0) || 0) - (Date.parse(x.createdAt || x.updatedAt || 0) || 0);
        }
        if (x.used !== y.used) return x.used ? 1 : -1;
        return left(x) - left(y) || x.name.localeCompare(y.name, "id");
    });
};

const row = i => `
    <div class="row${i.used ? " is-used" : ""}" data-id="${esc(i.id)}">
       <div class="ico">${esc(i.icon || CATS[i.cat] || "🍱")}</div>
       <div class="info">
           <b>${esc(i.name)}</b>
           <small>${i.qty} ${esc(i.unit)} · ${esc(i.loc)} · ${fmtShortDate(i.exp)}</small>
           ${i.notes ? `<span class="note-preview">${esc(i.notes)}</span>` : ""}
       </div>
       <div class="row-right">
           <span class="badge ${st(i)}">${esc(lbl(i))}</span>
       </div>
    </div>`;

const rowSel = i => `
    <div class="row${i.used ? " is-used" : ""}" data-id="${esc(i.id)}">
       <label class="ck" aria-label="Pilih ${esc(i.name)}"><input type="checkbox" class="pick" data-id="${esc(i.id)}"${picked.has(i.id) ? " checked" : ""}></label>
       <div class="ico">${esc(i.icon || CATS[i.cat] || "🍱")}</div>
       <div class="info">
           <b>${esc(i.name)}</b>
           <small>${i.qty} ${esc(i.unit)} · ${esc(i.loc)}</small>
           <small>${esc(i.cat)} · Exp ${fmtShortDate(i.exp)}</small>
           ${i.notes ? `<span class="note-preview">${esc(i.notes)}</span>` : ""}
       </div>
       <div class="row-right">
           <span class="badge ${st(i)}">${esc(lbl(i))}</span>
           <div class="row-acts">
               ${i.used
                   ? `<button type="button" class="qbtn restore" data-toggle-used="${esc(i.id)}" title="Pulihkan ke kulkas" aria-label="Pulihkan ${esc(i.name)}">↺</button>`
                   : `<button type="button" class="qbtn use" data-toggle-used="${esc(i.id)}" title="Tandai terpakai" aria-label="Tandai ${esc(i.name)} terpakai">✓</button>`}
           </div>
       </div>
    </div>`;

const list = () => {
    const a = visible();
    return a.length
        ? a.map(rowSel).join("")
        : `<div class="card empty">Tidak ada bahan yang cocok. Ketuk + untuk menambah atau ubah filter.</div>`;
};

const shelfPresetFor = (catName, locName) => {
    let days = SHELF_LIFE[catName] ?? 7;
    if (locName === "Freezer" && days < 30) days = 60;
    return days;
};

/* Tampilan Utama (Views) */
const V = {
    home() {
        const active = activeItems(),
            n = active.length,
            usedCount = S.items.filter(i => i.used).length,
            badList = sorted(active.filter(i => st(i) === "bad")),
            soonList = sorted(active.filter(i => st(i) === "soon")),
            okCount = active.filter(i => st(i) === "ok").length,
            b = badList.length,
            s = soonList.length,
            p = n ? Math.round((okCount + s * 0.5) / n * 100) : 0,
            progCls = p >= 70 ? "" : p >= 40 ? "warn" : "bad",
            u = [...badList, ...soonList].slice(0, 5),
            hariIni = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
            names = [...badList, ...soonList].slice(0, 3).map(i => i.name.toLowerCase()),
            nameTxt = names.length > 1
                ? names.slice(0, -1).join(", ") + ", dan " + names[names.length - 1]
                : names.join("");

        const ic = (path, size = 15, sw = 1.8) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`,
            clock = ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 14, 2),
            alert = ic('<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5h.01"/>', 14, 2),
            box = ic('<path d="M12 3l4 2.3v4.6L12 12.2 8 9.9V5.3L12 3z"/><path d="M6 12.5l4 2.3v4.6L6 21.7 2 19.4v-4.6l4-2.3z"/><path d="M18 12.5l4 2.3v4.6l-4 2.3-4-2.3v-4.6l4-2.3z"/>', 16),
            info = ic('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', 15),
            spark = ic('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z"/>', 16);

        const pr = i => {
            const sKey = st(i);
            return `
            <div class="row" data-id="${esc(i.id)}">
                <div class="ico">${esc(i.icon || CATS[i.cat] || "🍱")}</div>
                <div class="info">
                    <b>${esc(i.name)}</b>
                    <small>${i.qty} ${esc(i.unit)} · ${fmtShortDate(i.exp)}</small>
                    <small>${esc(i.cat)} · ${esc(i.loc)}</small>
                </div>
                <div class="row-right">
                    <span class="pa-b ${sKey}">${sKey === "bad" ? alert : clock}${esc(lbl(i))}</span>
                </div>
            </div>`;
        };

        return `
        <h1 class="hi">Halo, ${esc($("#uname").textContent)}! 👋</h1>

        ${b > 0 ? `
        <div class="banner-alert" role="alert">
            <span><b>${b} bahan kedaluwarsa / habis hari ini.</b> Segera periksa atau tandai terpakai.</span>
            <button type="button" data-filter-status="bad">Lihat</button>
        </div>` : ""}

        <div class="tipbox">
            <small>${spark} Sedikit perhatian, lebih banyak kesegaran</small>
            <h3>${n === 0 ? "Kulkasmu masih kosong." : (b + s) ? (b + s) + " bahan perlu segera digunakan." : "Semua bahan masih segar & aman!"}</h3>
            ${(b + s) ? `<button type="button" data-go="remind">Mulai dari ${esc(nameTxt)}. Lihat pengingat →</button>` : ""}
        </div>

        <section class="fresh">
            <div class="fresh-top">
                <div><small>Kesegaran kulkas</small><div class="pct">${p}%</div></div>
            </div>
            <div class="fresh-progress"><i class="${progCls}" style="width:${p}%"></i></div>
            <div class="fresh-stats">
                <div class="fs">
                    <div class="fs-h"><span>Bahan aktif</span><span class="fs-i">${box}</span></div>
                    <div class="fs-n">${n}<small>bahan</small></div>
                    <div class="fs-f">Hijau aman: ${okCount}</div>
                </div>
                <div class="fs mid">
                    <div class="fs-h"><span>Segera habis</span><span class="fs-i warn">${clock}</span></div>
                    <div class="fs-n">${s}<small>bahan</small></div>
                    <div class="fs-f warn">Sisa 1–${S.warn} hari</div>
                </div>
                <div class="fs">
                    <div class="fs-h"><span>Kedaluwarsa</span><span class="fs-i red">${alert}</span></div>
                    <div class="fs-n">${b}<small>bahan</small></div>
                    <div class="fs-f red">Sisa ≤ 0 hari</div>
                </div>
            </div>
            <div class="fresh-substats">
                <span>🟢 Aman: <b>${okCount}</b></span>
                <span>🟡 Segera: <b>${s}</b></span>
                <span>🔴 Habis: <b>${b}</b></span>
                <span>✓ Terpakai: <b>${usedCount}</b></span>
            </div>
        </section>

        <section class="pa">
            <div class="pa-h"><b>Perlu perhatian</b><button type="button" data-go="fridge">Lihat semua →</button></div>
            ${u.length
                ? u.map(pr).join("")
                : `<div class="empty" style="padding:18px">${n === 0 ? "Belum ada bahan aktif. Ketuk Tambah untuk mencatat bahan pertamamu." : "🎉 Semua aman, tidak ada yang mendekati kedaluwarsa."}</div>`}
        </section>

        <p class="pa-note">${info}<span>Per ${hariIni}. Merah: ≤ 0 hari · Kuning: 1–${S.warn} hari · Hijau: &gt; ${S.warn} hari.</span></p>`;
    },

    fridge() {
        const counts = {
            aktif: activeItems().length,
            semua: S.items.length,
            bad: activeItems().filter(i => st(i) === "bad").length,
            soon: activeItems().filter(i => st(i) === "soon").length,
            ok: activeItems().filter(i => st(i) === "ok").length,
            used: S.items.filter(i => i.used).length
        };
        const statusBtns = [
            ["aktif", "Aktif"],
            ["bad", "Kedaluwarsa"],
            ["soon", "Segera habis"],
            ["ok", "Aman"],
            ["used", "Terpakai"],
            ["semua", "Semua"]
        ];
        const hasFilter = cat !== "Semua" || locFilter !== "Semua" || statusFilter !== "aktif" || q.trim() !== "" || sortBy !== "exp-asc";
        const vis = visible();

        return `
        <h2 style="margin-top:6px">Isi kulkas</h2>
        <button type="button" class="btn add" data-add><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg> Tambah bahan</button>
        <input id="q" type="search" placeholder="Cari nama, kategori, lokasi, atau catatan…" value="${esc(q)}">

        <div class="status-tabs">
            ${statusBtns.map(([k, label]) => `
                <button type="button" class="status-tab${statusFilter === k ? " on" : ""}" data-status="${k}">${label}<b>${counts[k]}</b></button>
            `).join("")}
        </div>

        <div class="filter-grid">
            <select id="loc-filter" aria-label="Filter lokasi">
                <option value="Semua"${locFilter === "Semua" ? " selected" : ""}>Semua lokasi</option>
                ${LOCS.map(l => `<option value="${esc(l)}"${locFilter === l ? " selected" : ""}>${esc(l)}</option>`).join("")}
            </select>
            <select id="sort-by" aria-label="Urutkan bahan">
                <option value="exp-asc"${sortBy === "exp-asc" ? " selected" : ""}>Terdekat kedaluwarsa</option>
                <option value="exp-desc"${sortBy === "exp-desc" ? " selected" : ""}>Terlama kedaluwarsa</option>
                <option value="newest"${sortBy === "newest" ? " selected" : ""}>Terbaru ditambah</option>
                <option value="name-asc"${sortBy === "name-asc" ? " selected" : ""}>Nama (A–Z)</option>
            </select>
        </div>

        <div class="chips">
            ${["Semua", ...Object.keys(CATS)].map(c => `
                <button type="button" class="chip${c === cat ? " on" : ""}" data-cat="${esc(c)}">${esc(c === "Semua" ? "Semua" : (CATS[c] + " " + c))}</button>
            `).join("")}
        </div>

        <div class="list-meta">
            <span id="list-count">Menampilkan ${vis.length} dari ${S.items.length} bahan</span>
            ${hasFilter ? `<button type="button" id="reset-filter">Reset filter</button>` : ""}
        </div>

        <div class="bulk" id="bulk">
            <label class="ck all"><input type="checkbox" id="pickall"><span id="bcount"></span></label>
            <div class="bulk-actions">
                <button type="button" class="btn use-bulk" id="buse">Terpakai</button>
                <button type="button" class="btn del" id="bdel">Hapus</button>
            </div>
        </div>
        <div id="list">${list()}</div>`;
    },

    remind() {
        const a = sorted(activeItems().filter(i => left(i) <= S.warn));
        const perm = notifPerm();
        const permText = perm === "granted" ? "Izin browser: Aktif"
            : perm === "denied" ? "Izin browser: Diblokir"
            : perm === "unsupported" ? "Browser tidak mendukung push lokal"
            : "Izin browser: Belum diminta";
        const permCls = perm === "granted" ? "granted" : perm === "denied" ? "denied" : "";
        const dbInfo = window.FridgyDB ? window.FridgyDB.getStatus() : { mode: "local-only", message: "Mode lokal" };

        return `
        <h2 style="margin-top:6px">Pengingat kedaluwarsa</h2>
        <div class="card">
            <label class="line">
                <span>
                    <b>Aktifkan pengingat kedaluwarsa</b>
                    <small>Tampilkan badge &amp; notifikasi sebelum makanan habis</small>
                </span>
                <input id="notif" type="checkbox"${S.notif ? " checked" : ""}>
            </label>
            <label class="fld">
                Batas peringatan kuning (segera habis)
                <select id="warn">
                    ${[1, 2, 3, 5, 7, 14].map(d => `
                        <option value="${d}"${d === S.warn ? " selected" : ""}>1–${d} hari sebelum kedaluwarsa</option>
                    `).join("")}
                </select>
            </label>
            <span class="notif-status ${permCls}">${esc(permText)}</span>
            <div class="btn-row">
                <button type="button" class="btn sec" id="req-notif">${perm === "granted" ? "Notifikasi aktif ✓" : "Aktifkan notif"}</button>
                <button type="button" class="btn sec" id="test">Coba notifikasi</button>
            </div>
        </div>

        <h2>Akan diingatkan (${S.notif ? a.length : 0})</h2>
        ${S.notif && a.length
            ? a.map(row).join("")
            : `<div class="card empty">Tidak ada pengingat saat ini.</div>`}

        <h2>Sinkronisasi Supabase</h2>
        <div class="card" id="sync-status-box">
            ${renderSyncCardBody(dbInfo)}
        </div>

        <h2>Cadangan data (Ekspor / Impor)</h2>
        <div class="card">
            <p class="sync-meta" style="margin-bottom:4px">Simpan cadangan daftar kulkasmu secara manual atau pindahkan dari perangkat lain.</p>
            <div class="backup-grid">
                <button type="button" class="btn sec" id="exp-json">Ekspor JSON</button>
                <button type="button" class="btn sec" id="exp-csv">Ekspor CSV</button>
                <button type="button" class="btn sec" id="imp-data">Impor File</button>
            </div>
        </div>`;
    }
};

function updateBar() {
    const b = $("#bulk");
    if (!b) return;
    const v = visible(), n = v.filter(i => picked.has(i.id)).length;
    b.hidden = !v.length;
    $("#bcount").textContent = n ? n + " dipilih" : "Pilih semua";
    $("#bdel").disabled = !picked.size;
    $("#bdel").textContent = picked.size ? "Hapus (" + picked.size + ")" : "Hapus";
    $("#buse").disabled = !picked.size;
    $("#buse").textContent = picked.size ? "Terpakai (" + picked.size + ")" : "Terpakai";
    const all = $("#pickall");
    all.checked = v.length > 0 && n === v.length;
    all.indeterminate = n > 0 && n < v.length;
    document.querySelectorAll(".pick").forEach(c => c.checked = picked.has(c.dataset.id));
    const lc = $("#list-count");
    if (lc) lc.textContent = "Menampilkan " + v.length + " dari " + S.items.length + " bahan";
}

function updateBadges() {
    const due = S.notif ? activeItems().filter(i => left(i) <= S.warn).length : 0;
    const txt = due > 99 ? "99+" : String(due);
    const bell = $("#bell-dot");
    if (bell) {
        bell.hidden = due === 0;
        bell.textContent = txt;
    }
    const navB = $("#nav-badge");
    if (navB) {
        navB.hidden = due === 0;
        navB.textContent = txt;
    }
}

function render() {
    [...picked].forEach(id => S.items.some(x => x.id === id) || picked.delete(id));
    if (tab !== "fridge") picked.clear();
    $("#view").innerHTML = V[tab]();
    updateBar();
    document.body.dataset.tab = tab;
    updateBadges();
    document.querySelectorAll(".nav button").forEach(b =>
        b.classList.toggle("on", b.dataset.tab === tab)
    );
}

function toast(m) {
    const t = $("#toast");
    t.textContent = m;
    t.classList.add("on");
    clearTimeout(tt);
    tt = setTimeout(() => t.classList.remove("on"), 2600);
}

const close = () => $("#sheet").classList.remove("on");

function updatePresetHint() {
    const f = $("#f"), hint = $("#preset-hint");
    if (!f || !hint) return;
    const days = shelfPresetFor(f.cat.value, f.loc.value);
    const suggested = plus(days, f.buy.value || fmt(today()));
    hint.innerHTML = `<span>Saran umur simpan (${esc(f.cat.value)}${f.loc.value === "Freezer" ? " · Freezer" : ""}): <b>+${days} hari</b> (${fmtShortDate(suggested)})</span>
        <button type="button" data-apply-preset="${suggested}">Pakai</button>`;
}

function openSheet(id) {
    const i = id ? S.items.find(x => x.id === String(id)) : null;
    const defaultCat = "Sayuran";
    const defaultLoc = "Rak kulkas";
    const v = i || {
        name: "",
        cat: defaultCat,
        qty: 1,
        unit: "pcs",
        loc: defaultLoc,
        buy: plus(0),
        exp: plus(shelfPresetFor(defaultCat, defaultLoc)),
        notes: "",
        used: false
    };

    edit = i ? i.id : null;
    expManual = Boolean(i);

    const o = (a, x) =>
        a.map(k => `<option value="${esc(k)}"${k === x ? " selected" : ""}>${esc(k)}</option>`).join("");

    $("#sheet").innerHTML = `
    <form class="panel" id="f">
        <h2 style="margin-top:0">${i ? "Ubah bahan makanan" : "Tambah bahan makanan"}</h2>

        <label class="fld">
            Nama bahan
            <input name="name" required maxlength="60" placeholder="cth. Bayam segar" value="${esc(v.name)}">
        </label>

        <div class="fld">
            Ikon
            <div class="iconbox">
                <div class="ico" id="prev">${esc(v.icon || CATS[v.cat] || "🍱")}</div>
                <input name="icon" maxlength="8" autocomplete="off" placeholder="Ketik atau pilih emoji" value="${esc(v.icon || "")}">
            </div>
            <div class="emojis">
                ${EMOJIS.map(e => `
                    <button type="button" class="em${e === v.icon ? " on" : ""}" data-e="${e}">${e}</button>
                `).join("")}
            </div>
        </div>

        <div class="g2">
            <label class="fld">
                Kategori
                <select name="cat">${o(Object.keys(CATS), v.cat)}</select>
            </label>
            <label class="fld">
                Lokasi kulkas
                <select name="loc">${o(LOCS, v.loc)}</select>
            </label>
        </div>

        <div class="g2">
            <label class="fld">
                Jumlah
                <input name="qty" type="number" min="0.1" step="any" required value="${v.qty}">
            </label>
            <label class="fld">
                Satuan
                <select name="unit">${o(UNITS, v.unit)}</select>
            </label>
        </div>

        <div class="g2">
            <label class="fld">
                Tanggal beli
                <input name="buy" type="date" value="${esc(v.buy || "")}">
            </label>
            <label class="fld">
                Tanggal kedaluwarsa
                <input name="exp" type="date" required value="${esc(v.exp)}">
            </label>
        </div>

        <div class="preset-hint" id="preset-hint"></div>

        <div class="chips">
            ${[["+3 hari", 3], ["+1 minggu", 7], ["+1 bulan", 30], ["+3 bulan", 90]].map(x => `
                <button type="button" class="chip" data-q="${x[1]}">${x[0]}</button>
            `).join("")}
        </div>

        <label class="fld">
            Catatan (opsional)
            <textarea name="notes" maxlength="200" placeholder="cth. Sisa setengah bungkus, untuk sayur bening">${esc(v.notes || "")}</textarea>
        </label>

        <button class="btn" type="submit">Simpan</button>
        ${i ? `
            <div class="btn-row">
                <button type="button" class="btn ${i.used ? "restore-btn" : "used-btn"}" id="toggle-used-modal">
                    ${i.used ? "↺ Pulihkan ke kulkas" : "✓ Tandai terpakai"}
                </button>
                <button type="button" class="btn del" id="del">Hapus item</button>
            </div>` : ""}
        <button type="button" class="btn sec" id="x">Batal</button>
    </form>`;

    updatePresetHint();
    $("#sheet").classList.add("on");
}

function toggleUsed(id) {
    const item = S.items.find(x => x.id === String(id));
    if (!item) return;
    item.used = !item.used;
    item.usedAt = item.used ? new Date().toISOString() : null;
    item.updatedAt = new Date().toISOString();
    saveLocal();
    render();
    toast(item.used ? `"${item.name}" ditandai terpakai` : `"${item.name}" dikembalikan ke kulkas`);
    upsertCloud([item]);
}

/* Ekspor & Impor Data */
function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportJSON() {
    const payload = {
        app: "Fridgy",
        version: 2,
        exportedAt: new Date().toISOString(),
        user: user || "lokal",
        settings: { warn: S.warn, notif: S.notif },
        items: S.items
    };
    downloadFile(
        `fridgy-backup-${fmt(today())}.json`,
        JSON.stringify(payload, null, 2),
        "application/json;charset=utf-8"
    );
    toast("Backup JSON berhasil diunduh");
}

const csvCell = v => {
    const s = String(v ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function exportCSV() {
    const headers = ["id", "nama", "kategori", "jumlah", "satuan", "lokasi", "tanggal_beli", "tanggal_kedaluwarsa", "status", "terpakai", "catatan", "ikon"];
    const lines = [headers.join(",")];
    for (const i of sorted(S.items)) {
        lines.push([
            i.id, i.name, i.cat, i.qty, i.unit, i.loc, i.buy, i.exp,
            statusLabel(i), i.used ? "ya" : "tidak", i.notes || "", i.icon || ""
        ].map(csvCell).join(","));
    }
    downloadFile(
        `fridgy-backup-${fmt(today())}.csv`,
        "\uFEFF" + lines.join("\r\n"),
        "text/csv;charset=utf-8"
    );
    toast("Data CSV berhasil diunduh");
}

function parseCSV(text) {
    const rows = [];
    let rowArr = [], cell = "", inQuotes = false;
    const clean = text.replace(/^\uFEFF/, "");
    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i], next = clean[i + 1];
        if (inQuotes) {
            if (ch === '"' && next === '"') { cell += '"'; i++; }
            else if (ch === '"') inQuotes = false;
            else cell += ch;
        } else {
            if (ch === '"') inQuotes = true;
            else if (ch === ",") { rowArr.push(cell); cell = ""; }
            else if (ch === "\n" || ch === "\r") {
                if (ch === "\r" && next === "\n") i++;
                rowArr.push(cell);
                if (rowArr.some(x => x.trim() !== "")) rows.push(rowArr);
                rowArr = [];
                cell = "";
            } else cell += ch;
        }
    }
    rowArr.push(cell);
    if (rowArr.some(x => x.trim() !== "")) rows.push(rowArr);
    return rows;
}

function importFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
        try {
            const text = String(reader.result || "");
            let incoming = [];
            if (file.name.toLowerCase().endsWith(".json") || text.trim().startsWith("{") || text.trim().startsWith("[")) {
                const parsed = JSON.parse(text);
                const arr = Array.isArray(parsed) ? parsed : (parsed.items || []);
                if (!Array.isArray(arr)) throw new Error("Format JSON tidak valid");
                incoming = arr.map(normalizeItem).filter(Boolean);
                if (parsed && parsed.settings && Number(parsed.settings.warn) >= 1) {
                    S.warn = Number(parsed.settings.warn);
                }
            } else {
                const rows = parseCSV(text);
                if (rows.length < 2) throw new Error("File CSV kosong atau tidak memiliki data");
                const head = rows[0].map(h => h.trim().toLowerCase());
                const get = (r, keys) => {
                    for (const k of keys) {
                        const idx = head.indexOf(k);
                        if (idx >= 0 && r[idx] !== undefined) return r[idx].trim();
                    }
                    return "";
                };
                incoming = rows.slice(1).map(r => normalizeItem({
                    id: get(r, ["id"]) || genId(),
                    name: get(r, ["nama", "name"]),
                    cat: get(r, ["kategori", "cat"]),
                    qty: get(r, ["jumlah", "qty"]) || 1,
                    unit: get(r, ["satuan", "unit"]) || "pcs",
                    loc: get(r, ["lokasi", "loc"]),
                    buy: get(r, ["tanggal_beli", "buy"]),
                    exp: get(r, ["tanggal_kedaluwarsa", "exp"]),
                    used: ["ya", "true", "1", "terpakai"].includes(get(r, ["terpakai", "used"]).toLowerCase()) || get(r, ["status"]).toLowerCase() === "terpakai",
                    notes: get(r, ["catatan", "notes"]),
                    icon: get(r, ["ikon", "icon"])
                })).filter(Boolean);
            }

            if (!incoming.length) {
                toast("Tidak ada item valid ditemukan di file");
                return;
            }

            const map = new Map(S.items.map(i => [i.id, i]));
            for (const item of incoming) {
                item.updatedAt = new Date().toISOString();
                map.set(item.id, item);
            }
            S.items = [...map.values()];
            saveLocal();
            render();
            toast(incoming.length + " bahan berhasil diimpor");
            await upsertCloud(incoming);
        } catch (err) {
            toast("Gagal impor: " + (err.message || "format tidak didukung"));
        }
    };
    reader.readAsText(file, "utf-8");
}

/* Event Handlers */
$("#view").addEventListener("click", e => {
    if (e.target.closest("[data-add]")) return openSheet();
    if (e.target.closest(".ck")) return;

    const tog = e.target.closest("[data-toggle-used]");
    if (tog) return toggleUsed(tog.dataset.toggleUsed);

    if (e.target.id === "buse" && picked.size) {
        const changed = [];
        const nowIso = new Date().toISOString();
        for (const item of S.items) {
            if (picked.has(item.id) && !item.used) {
                item.used = true;
                item.usedAt = nowIso;
                item.updatedAt = nowIso;
                changed.push(item);
            }
        }
        picked.clear();
        saveLocal();
        render();
        toast(changed.length ? changed.length + " item ditandai terpakai" : "Item terpilih sudah terpakai");
        if (changed.length) upsertCloud(changed);
        return;
    }

    if (e.target.id === "bdel" && picked.size) {
        const ids = [...picked];
        if (!confirm("Hapus " + ids.length + " item yang dipilih?")) return;
        S.items = S.items.filter(x => !picked.has(x.id));
        picked.clear();
        saveLocal();
        render();
        toast(ids.length + " item dihapus");
        deleteCloud(ids);
        return;
    }

    if (e.target.id === "reset-filter") {
        q = "";
        cat = "Semua";
        locFilter = "Semua";
        statusFilter = "aktif";
        sortBy = "exp-asc";
        render();
        return;
    }

    const stBtn = e.target.closest("[data-status]");
    if (stBtn) {
        statusFilter = stBtn.dataset.status;
        render();
        return;
    }

    const fsBtn = e.target.closest("[data-filter-status]");
    if (fsBtn) {
        statusFilter = fsBtn.dataset.filterStatus;
        tab = "fridge";
        render();
        scrollTo(0, 0);
        return;
    }

    const c = e.target.closest(".chip[data-cat]");
    if (c) {
        cat = c.dataset.cat;
        render();
        return;
    }

    if (e.target.id === "req-notif") {
        if (!("Notification" in window)) return toast("Browser tidak mendukung notifikasi");
        Notification.requestPermission().then(res => {
            if (res === "granted") {
                toast("Notifikasi browser diaktifkan!");
                sendSystemNotification("Fridgy Aktif", "Pengingat kedaluwarsa siap digunakan.");
            } else {
                toast("Izin notifikasi belum diberikan");
            }
            render();
        });
        return;
    }

    if (e.target.id === "test") {
        const i = sorted(activeItems())[0];
        const msg = i ? i.name + ": " + lbl(i) : "Belum ada bahan makanan aktif.";
        sendSystemNotification("Pengingat Fridgy", msg);
        return;
    }

    if (e.target.id === "sync-now") {
        syncWithCloud(true);
        return;
    }

    if (e.target.id === "exp-json") return exportJSON();
    if (e.target.id === "exp-csv") return exportCSV();
    if (e.target.id === "imp-data") return $("#import-file").click();

    const g = e.target.closest("[data-go]");
    if (g) {
        tab = g.dataset.go;
        render();
        scrollTo(0, 0);
        return;
    }

    const r = e.target.closest(".row");
    if (r) openSheet(r.dataset.id);
});

$("#view").addEventListener("input", e => {
    if (e.target.id === "q") {
        q = e.target.value;
        $("#list").innerHTML = list();
        updateBar();
    }
});

$("#view").addEventListener("change", e => {
    if (e.target.classList.contains("pick")) {
        const id = String(e.target.dataset.id);
        e.target.checked ? picked.add(id) : picked.delete(id);
        updateBar();
    }

    if (e.target.id === "pickall") {
        visible().forEach(i => e.target.checked ? picked.add(i.id) : picked.delete(i.id));
        updateBar();
    }

    if (e.target.id === "loc-filter") {
        locFilter = e.target.value;
        render();
    }

    if (e.target.id === "sort-by") {
        sortBy = e.target.value;
        render();
    }

    if (e.target.id === "notif") {
        S.notif = e.target.checked;
        saveLocal();
        render();
        pushProfile();
    }

    if (e.target.id === "warn") {
        S.warn = +e.target.value;
        saveLocal();
        render();
        pushProfile();
    }
});

$("#import-file").addEventListener("change", e => {
    const file = e.target.files && e.target.files[0];
    if (file) importFile(file);
    e.target.value = "";
});

$("#sheet").addEventListener("click", e => {
    const t = e.target;
    if (t.id === "sheet" || t.id === "x") return close();

    if (t.dataset.applyPreset) {
        $("#f").exp.value = t.dataset.applyPreset;
        expManual = false;
        return;
    }

    if (t.dataset.q) {
        const f = $("#f");
        f.exp.value = plus(+t.dataset.q, f.buy.value || fmt(today()));
        expManual = true;
        return;
    }

    if (t.dataset.e) {
        const n = $("#f").icon;
        n.value = n.value === t.dataset.e ? "" : t.dataset.e;
        sync();
        return;
    }

    if (t.id === "toggle-used-modal" && edit) {
        close();
        toggleUsed(edit);
        return;
    }

    if (t.id === "del" && edit) {
        if (!confirm("Hapus item ini?")) return;
        const delId = edit;
        S.items = S.items.filter(x => x.id !== delId);
        saveLocal();
        close();
        render();
        toast("Item dihapus");
        deleteCloud([delId]);
    }
});

$("#sheet").addEventListener("input", e => {
    const f = $("#f");
    if (!f) return;
    if (e.target.name === "exp") expManual = true;
    sync();
    updatePresetHint();
});

$("#sheet").addEventListener("change", e => {
    const f = $("#f");
    if (!f) return;
    if ((e.target.name === "cat" || e.target.name === "loc" || e.target.name === "buy") && !expManual && !edit) {
        const days = shelfPresetFor(f.cat.value, f.loc.value);
        f.exp.value = plus(days, f.buy.value || fmt(today()));
    }
    sync();
    updatePresetHint();
});

$("#sheet").addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target;
    const d = Object.fromEntries(new FormData(f));
    d.name = String(d.name || "").trim();
    d.qty = Number(d.qty);
    d.icon = pic(d.icon);
    d.notes = String(d.notes || "").trim();

    if (!d.name) return toast("Nama bahan wajib diisi");
    if (!(d.qty > 0)) return toast("Jumlah harus lebih dari 0");
    if (!parseLocalDate(d.exp)) return toast("Tanggal kedaluwarsa tidak valid");

    const nowIso = new Date().toISOString();
    let savedItem;

    if (edit) {
        const existing = S.items.find(x => x.id === edit);
        if (existing) {
            Object.assign(existing, d, { updatedAt: nowIso });
            savedItem = existing;
        }
    } else {
        savedItem = normalizeItem({
            id: genId(),
            ...d,
            used: false,
            createdAt: nowIso,
            updatedAt: nowIso
        });
        S.items.push(savedItem);
    }

    saveLocal();
    close();
    render();
    toast(edit ? "Perubahan disimpan" : "Item ditambahkan");
    if (savedItem) upsertCloud([savedItem]);
});

document.querySelectorAll(".nav button").forEach(b =>
    b.onclick = () => {
        if (b.dataset.act === "add") return openSheet();
        tab = b.dataset.tab;
        render();
        scrollTo(0, 0);
    }
);

$("#bell").onclick = () => { tab = "remind"; render(); scrollTo(0, 0); };
$("#loc").onclick = () => { tab = "home"; render(); scrollTo(0, 0); };
$("#sync-pill").onclick = () => {
    if (tab === "remind") syncWithCloud(true);
    else { tab = "remind"; render(); scrollTo(0, 0); }
};

function sync() {
    const f = $("#f");
    if (!f) return;
    const v = pic(f.icon.value);
    $("#prev").textContent = v || CATS[f.cat.value] || "🍱";
    document.querySelectorAll(".em").forEach(b =>
        b.classList.toggle("on", b.dataset.e === v)
    );
}

const showDate = () => {
    $("#date").textContent = new Date().toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    });
};
showDate();
render();

/* Ganti hari -> tanggal & status ikut diperbarui */
let lastDay = fmt(today());
setInterval(() => {
    if (fmt(today()) !== lastDay) {
        lastDay = fmt(today());
        showDate();
        render();
        checkDailyNotification();
    }
}, 15000);

/* Sinkron ulang saat kembali online */
window.addEventListener("online", () => {
    if (user) syncWithCloud(false);
});

/* Registrasi PWA Service Worker (hanya di http/https, aman untuk file://) */
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./service-worker.js").catch(() => {});
    });
}

/* ====== Modul Login, Avatar, Splash ====== */
(() => {
    const SESSION = "fridgy_session";

    const face = (y = 64, open = false) => `
    <ellipse class="av-eye" cx="40" cy="${y}" rx="3.6" ry="4.6" fill="#2a1a14"/>
    <circle cx="41.3" cy="${y - 1.8}" r="1.3" fill="#fff"/>
    <ellipse class="av-eye" cx="60" cy="${y}" rx="3.6" ry="4.6" fill="#2a1a14"/>
    <circle cx="61.3" cy="${y - 1.8}" r="1.3" fill="#fff"/>
    <circle cx="32" cy="${y + 7}" r="3.6" fill="#ff6f91" opacity=".5"/>
    <circle cx="68" cy="${y + 7}" r="3.6" fill="#ff6f91" opacity=".5"/>
    ${open
        ? `<path d="M44 ${y + 6} Q50 ${y + 16} 56 ${y + 6}Z" fill="#7a1f2b"/>`
        : `<path d="M44 ${y + 7} Q50 ${y + 12} 56 ${y + 7}" fill="none" stroke="#2a1a14" stroke-width="2" stroke-linecap="round"/>`}`;

    const AVATARS = [
        { id: "jeruk", nama: "Jeruk", bg: "#3b7bbf", y: 64, art: `
            <path d="M50 38 Q50 28 56 24" stroke="#2f7d32" stroke-width="2.5" fill="none" stroke-linecap="round"/>
            <path d="M52 30 Q64 20 72 30 Q60 38 52 30Z" fill="#3fb34f"/>
            <circle cx="50" cy="82" r="42" fill="#f08a3c"/>` },
        { id: "ceri", nama: "Ceri", bg: "#1f4e79", y: 78, art: `
            <path d="M34 62 Q38 34 56 22 M66 62 Q64 36 56 22" stroke="#3fa34d" stroke-width="3" fill="none" stroke-linecap="round"/>
            <path d="M56 22 Q70 14 80 24 Q66 32 56 22Z" fill="#3fb34f"/>
            <circle cx="32" cy="82" r="26" fill="#d6103f"/>
            <circle cx="68" cy="82" r="26" fill="#f0284f"/>` },
        { id: "melon", nama: "Melon", bg: "#e2eddc", y: 68, art: `
            <circle cx="52" cy="86" r="42" fill="#6fbf3f"/>
            <path d="M28 56 Q50 50 76 58" stroke="#58a62f" stroke-width="2.5" fill="none"/>
            <g transform="translate(34 46)"><circle r="2.6" fill="#f5b700"/>
            <g fill="#ffe14d"><circle cx="0" cy="-4.6" r="2.6"/><circle cx="4.4" cy="-1.4" r="2.6"/><circle cx="2.7" cy="3.8" r="2.6"/><circle cx="-2.7" cy="3.8" r="2.6"/><circle cx="-4.4" cy="-1.4" r="2.6"/></g>
            <circle r="2.4" fill="#f5b700"/></g>` },
        { id: "apel", nama: "Apel", bg: "#1fb3d4", y: 64, art: `
            <path d="M50 40 Q48 26 56 16" stroke="#5a3a22" stroke-width="3.5" fill="none" stroke-linecap="round"/>
            <path d="M50 42 C36 28 8 40 10 70 C12 98 38 104 50 96 C62 104 88 98 90 70 C92 40 64 28 50 42Z" fill="#ee4a3b"/>` },
        { id: "persik", nama: "Persik", bg: "#ffe3d8", y: 64, art: `
            <path d="M50 40 Q62 24 78 30 Q68 46 50 40Z" fill="#3fb34f"/>
            <circle cx="50" cy="82" r="42" fill="#ff9d86"/>
            <path d="M50 40 Q38 70 50 100" stroke="#f27d68" stroke-width="2.5" fill="none"/>
            <circle cx="72" cy="62" r="12" fill="#ffc4a8" opacity=".6"/>` },
        { id: "nanas", nama: "Nanas", bg: "#fff6c6", y: 70, art: `
            <path d="M50 42 L34 14 L45 32 L50 8 L55 32 L66 14Z" fill="#3fa34d"/>
            <ellipse cx="50" cy="76" rx="34" ry="36" fill="#ffe600"/>
            <path d="M28 54 L70 98 M44 44 L78 80 M72 54 L30 98 M56 44 L22 80" stroke="#f0c800" stroke-width="1.5" opacity=".6"/>`, open: true },
        { id: "stroberi", nama: "Stroberi", bg: "#fbe3e3", y: 70, art: `
            <path d="M50 108 C24 96 6 74 12 56 C16 44 36 42 50 46 C64 42 84 44 88 56 C94 74 76 96 50 108Z" fill="#ee5a78"/>
            <path d="M50 52 L32 40 L44 44 L50 32 L56 44 L68 40Z" fill="#3fb34f"/>
            <g fill="#ffd8a8"><ellipse cx="22" cy="66" rx="1.6" ry="2.4"/><ellipse cx="78" cy="66" rx="1.6" ry="2.4"/><ellipse cx="30" cy="90" rx="1.6" ry="2.4"/><ellipse cx="70" cy="90" rx="1.6" ry="2.4"/></g>` },
        { id: "mangga", nama: "Mangga", bg: "#dff3ef", y: 70, art: `
            <path d="M52 40 Q66 24 82 32 Q70 48 52 40Z" fill="#2f9e44"/>
            <ellipse cx="50" cy="82" rx="42" ry="40" fill="#ffb02e" transform="rotate(-14 50 82)"/>
            <path d="M14 86 Q28 106 62 100" stroke="#ff7a1a" stroke-width="10" fill="none" opacity=".35" stroke-linecap="round"/>`, open: true },
        { id: "pir", nama: "Pir", bg: "#eaf3d2", y: 76, art: `
            <path d="M50 34 Q50 22 57 14" stroke="#6b4226" stroke-width="3.5" fill="none" stroke-linecap="round"/>
            <path d="M54 24 Q68 14 78 24 Q64 32 54 24Z" fill="#3fb34f"/>
            <path d="M50 32 C42 32 40 42 38 50 C26 58 20 74 24 90 C28 108 72 108 76 90 C80 74 74 58 62 50 C60 42 58 32 50 32Z" fill="#b5d93a"/>
            <ellipse cx="34" cy="78" rx="3.5" ry="9" fill="#fff" opacity=".3"/>` }
    ];

    const svg = (a, w = false) =>
        `<svg viewBox="0 0 100 100" aria-hidden="true">${w ? `<rect width="100" height="100" fill="${a.bg}"/>` : ""}${a.art}${face(a.y, a.open)}</svg>`;

    const avKey = n => "fridgy_avatar:" + n,
        getAv = n => { try { return localStorage.getItem(avKey(n)); } catch (e) { return null; } },
        setAv = (n, id) => { try { localStorage.setItem(avKey(n), id); } catch (e) {} },
        avIndex = id => AVATARS.findIndex(a => a.id === id);

    const form = $("#au-login"),
        input = $("#au-lu"),
        msg = t => { $("#au-msg").textContent = t || ""; };

    let me = null, sel = 5, mode = "first";

    const saved = () => {
        try {
            return localStorage.getItem(SESSION) || sessionStorage.getItem(SESSION);
        } catch (e) { return null; }
    };

    const clearSession = () => {
        try {
            localStorage.removeItem(SESSION);
            sessionStorage.removeItem(SESSION);
        } catch (e) {}
    };

    const showBarAvatar = () => {
        const k = avIndex(getAv(me)),
            a = AVATARS[k >= 0 ? k : 5];
        $("#av").innerHTML = svg(a);
    };
    window.FridgyAppRefreshAvatar = showBarAvatar;

    const enter = n => {
        me = n;
        user = n;
        S = load();
        $("#uname").textContent = n;
        showBarAvatar();
        document.body.classList.add("authed");
        tab = "home";
        q = "";
        cat = "Semua";
        locFilter = "Semua";
        statusFilter = "aktif";
        sortBy = "exp-asc";
        render();
        scrollTo(0, 0);
        syncWithCloud(false);
    };

    $("#av-grid").innerHTML = AVATARS.map((a, i) =>
        `<button type="button" class="av-tile" role="radio" aria-label="${a.nama}" data-i="${i}" style="animation-delay:${i * 60}ms"><span class="av-c" style="background:${a.bg}">${svg(a)}</span></button>`
    ).join("");

    const select = (i, anim = true) => {
        sel = i;
        const a = AVATARS[i], p = $("#av-preview");
        document.querySelectorAll(".av-tile").forEach((t, k) => {
            t.classList.remove("sel");
            t.setAttribute("aria-checked", k === i);
            if (k === i) { void t.offsetWidth; t.classList.add("sel"); }
        });
        p.innerHTML = svg(a);
        if (anim) {
            p.classList.remove("pop");
            void p.offsetWidth;
            p.classList.add("pop");
        }
        $("#av-label").innerHTML = `Avatar terpilih: <b>${a.nama}</b>`;
    };

    const openPicker = m => {
        mode = m;
        const k = avIndex(getAv(me));
        select(k >= 0 ? k : 5, false);
        $("#avatar").classList.add("open");
        $("#avatar").scrollTop = 0;
    };

    const closePicker = () => $("#avatar").classList.remove("open");

    $("#av-grid").addEventListener("click", e => {
        const t = e.target.closest(".av-tile");
        if (t) select(+t.dataset.i);
    });

    $("#av-back").onclick = () => {
        closePicker();
        if (mode === "first") {
            clearSession();
            me = null;
        }
    };

    $("#av-pick").addEventListener("click", e => {
        const b = e.currentTarget,
            r = document.createElement("span"),
            z = b.getBoundingClientRect(),
            m = Math.max(z.width, z.height);

        r.className = "av-rip";
        r.style.cssText = `width:${m}px;height:${m}px;left:${e.clientX - z.left - m / 2}px;top:${e.clientY - z.top - m / 2}px`;
        b.appendChild(r);
        setTimeout(() => r.remove(), 600);

        setAv(me, AVATARS[sel].id);
        closePicker();

        if (mode === "first") {
            enter(me);
            toast("Selamat datang, " + me + "!");
        } else {
            showBarAvatar();
            pushProfile();
            toast("Avatar " + AVATARS[sel].nama + " dipilih!");
        }
    });

    const menu = $("#menu"),
        setMenu = on => {
            menu.hidden = !on;
            $("#user").setAttribute("aria-expanded", on);
        };
    $("#user").onclick = e => { e.stopPropagation(); setMenu(menu.hidden); };
    $("#m-sync").onclick = () => { setMenu(false); syncWithCloud(true); };
    $("#m-export").onclick = () => { setMenu(false); exportJSON(); };
    $("#m-av").onclick = () => { setMenu(false); openPicker("change"); };
    document.addEventListener("click", e => {
        if (!menu.hidden && !e.target.closest("#menu")) setMenu(false);
    });

    form.onsubmit = e => {
        e.preventDefault();
        const n = input.value.trim();
        if (!n) return msg("Username wajib diisi");

        clearSession();
        try {
            (($("#au-remember").checked) ? localStorage : sessionStorage).setItem(SESSION, n);
        } catch (err) {}

        me = n;
        if (getAv(n)) {
            enter(n);
            toast("Selamat datang, " + n + "!");
        } else {
            openPicker("first");
        }
    };

    input.oninput = () => msg("");

    $("#au-help").onclick = () => toast("Gunakan username yang sama di HP & laptop untuk sinkronisasi Supabase");

    document.querySelectorAll(".au-terms a").forEach(a =>
        a.onclick = e => e.preventDefault()
    );

    $("#logout").onclick = () => {
        setMenu(false);
        clearSession();
        me = null;
        user = null;
        S = fresh();
        closePicker();
        document.body.classList.remove("authed");
        form.reset();
        msg("");
        toast("Berhasil keluar");
    };

    setTimeout(() => $("#sp1").classList.add("off"), 1800);
    setTimeout(() => {
        const sp = $("#splash"), u = saved();
        if (u) {
            me = u;
            if (getAv(u)) enter(u);
            else openPicker("first");
        }
        sp.classList.add("out");
        setTimeout(() => sp.remove(), 500);
    }, 2800);
})();

/* Tombol + mengambang di Beranda */
(() => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fab";
    b.setAttribute("aria-label", "Tambah bahan");
    b.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    b.onclick = () => openSheet();
    document.body.appendChild(b);
})();
