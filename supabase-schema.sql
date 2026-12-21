-- ============================================================
-- SKEMA DATABASE SUPABASE UNTUK FRIDGY
-- Cara pakai:
-- 1. Buka Dashboard Supabase > SQL Editor > New query
-- 2. Tempel seluruh isi file ini lalu klik Run
-- ============================================================

-- 1. Tabel profil & pengaturan pengguna (per username / ruang keluarga)
CREATE TABLE IF NOT EXISTS public.fridgy_profiles (
    username TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    avatar TEXT,
    warn_days INTEGER NOT NULL DEFAULT 3 CHECK (warn_days BETWEEN 1 AND 30),
    notif_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel bahan makanan kulkas
CREATE TABLE IF NOT EXISTS public.fridgy_items (
    id TEXT PRIMARY KEY,
    owner_username TEXT NOT NULL,
    name TEXT NOT NULL,
    icon TEXT DEFAULT '',
    cat TEXT NOT NULL DEFAULT 'Sayuran',
    qty NUMERIC NOT NULL DEFAULT 1 CHECK (qty > 0),
    unit TEXT NOT NULL DEFAULT 'pcs',
    loc TEXT NOT NULL DEFAULT 'Rak kulkas',
    buy DATE,
    exp DATE NOT NULL,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    used_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'aman'
        CHECK (status IN ('aman', 'segera habis', 'kedaluwarsa', 'terpakai')),
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index agar filter & urutkan berdasarkan tanggal kedaluwarsa tetap cepat
CREATE INDEX IF NOT EXISTS idx_fridgy_items_owner_exp
    ON public.fridgy_items (owner_username, exp);

CREATE INDEX IF NOT EXISTS idx_fridgy_items_status
    ON public.fridgy_items (owner_username, status);

-- Trigger otomatis memperbarui updated_at
CREATE OR REPLACE FUNCTION public.set_fridgy_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fridgy_profiles_updated_at ON public.fridgy_profiles;
CREATE TRIGGER trg_fridgy_profiles_updated_at
    BEFORE UPDATE ON public.fridgy_profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_fridgy_updated_at();

DROP TRIGGER IF EXISTS trg_fridgy_items_updated_at ON public.fridgy_items;
CREATE TRIGGER trg_fridgy_items_updated_at
    BEFORE UPDATE ON public.fridgy_items
    FOR EACH ROW EXECUTE FUNCTION public.set_fridgy_updated_at();

-- 3. Row Level Security (RLS)
-- Catatan: Untuk MVP tanpa email/password (memakai username / kode keluarga bersama),
-- policy di bawah mengizinkan akses baca/tulis melalui publishable key.
-- Jika nanti menambahkan Supabase Auth, ganti USING (true) menjadi auth.uid() = user_id.
ALTER TABLE public.fridgy_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fridgy_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fridgy_profiles_public_all" ON public.fridgy_profiles;
CREATE POLICY "fridgy_profiles_public_all"
    ON public.fridgy_profiles
    FOR ALL
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "fridgy_items_public_all" ON public.fridgy_items;
CREATE POLICY "fridgy_items_public_all"
    ON public.fridgy_items
    FOR ALL
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);
