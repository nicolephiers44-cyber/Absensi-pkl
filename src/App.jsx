
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import "./App.css";


const FUNCTION_NAME = "swift-responder";

function getWaktuJakarta() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  return Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );
}

const today = () => {
  const waktu = getWaktuJakarta();
  return `${waktu.year}-${waktu.month}-${waktu.day}`;
};

const sudahLewatBatasAbsen = () =>
  Number(getWaktuJakarta().hour) >= 8;

function getKeterangan(status) {
  if (status === "hadir") return "Tepat waktu";
  if (status === "terlambat") return "Terlambat";
  if (status === "izin") return "Izin disetujui";
  if (status === "sakit") return "Sakit disetujui";
  if (status === "belum_absen") return "Belum melakukan absensi";
  return "-";
}

const formatDate = (date) =>
  date
    ? new Date(date + "T00:00:00").toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      })
    : "-";

const formatTime = (date) =>
  date
    ? new Date(date).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      })
    : "-";


async function callFunction(body) {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error("Sesi login tidak valid. Silakan login ulang.");
  }

  const { data, error } = await supabase.functions.invoke(
    FUNCTION_NAME,
    {
      body,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    },
  );

  if (error) {
    throw new Error(error.message || "Gagal menghubungi server.");
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data;
}

function ErrorMessage({ children }) {
  return children ? <div className="error-message">{children}</div> : null;
}

function Loading() {
  return <div className="loading">Memuat data...</div>;
}


function Empty({ children = "Belum ada data." }) {
  return <div className="empty-state">{children}</div>;
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSession() {
      const { data } = await supabase.auth.getSession();

      if (data.session && active) {
        await loadProfile(data.session);
      } else if (active) {
        setLoading(false);
      }
    }

    loadSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!newSession) {
        setSession(null);
        setProfile(null);
        setLoading(false);
      } else {
        setSession(newSession);
        setTimeout(() => loadProfile(newSession), 0);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function loadProfile(currentSession) {
    setLoading(true);
    setError("");

    try {
      const { data, error: profileError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", currentSession.user.id)
        .single();

      if (profileError) throw profileError;

      if (!["admin", "peserta", "kantor"].includes(data.role)) {
        throw new Error("Role akun tidak dikenali.");
      }

      if (data.role === "peserta") {
        const { data: peserta, error: pesertaError } = await supabase
          .from("peserta")
          .select("status")
          .eq("profile_id", data.id)
          .single();

        if (pesertaError) throw pesertaError;

        if (peserta.status !== "aktif") {
          await supabase.auth.signOut();
          throw new Error("Akun peserta sudah tidak aktif.");
        }
      }

      setSession(currentSession);
      setProfile(data);
    } catch (err) {
      setProfile(null);
      setError(err.message || "Gagal memuat profil.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(email, password) {
    setError("");

    const { data, error: loginError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (loginError) throw loginError;

    await loadProfile(data.session);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }

  if (loading) return <Loading />;

  if (!session || !profile) {
    return (
      <LoginPage onLogin={handleLogin} error={error} />
    );
  }

  if (profile.role === "admin") {
    return <AdminDashboard profile={profile} onLogout={handleLogout} />;
  }

  if (profile.role === "kantor") {
    return <OfficeDashboard profile={profile} onLogout={handleLogout} />;
  }

  return (
    <ParticipantDashboard
      profile={profile}
      onLogout={handleLogout}
    />
  );
}

/* =========================
   LOGIN
========================= */

function LoginPage({ onLogin, error }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      await onLogin(email.trim(), password);
    } catch (err) {
      setMessage(err.message || "Email atau password salah.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-container">
      <form className="login-card" onSubmit={submit}>
<img
  src="/logo-bps.png"
  alt="Logo BPS"
  className="logo-bps-login"
/> <h3>BADAN PUSAT STATISTIK</h3>       
        <p>Silakan masuk menggunakan akun terdaftar.</p>

        <ErrorMessage>{message || error}</ErrorMessage>

        <label>Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Masukkan email"
          required
        />

        <label>Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Masukkan password"
          required
        />

        <button type="submit" disabled={loading}>
          {loading ? "Memproses..." : "Login"}
        </button>
      </form>
    </div>
  );
}

/* =========================
   LAYOUT
========================= */


function Layout({ title, profile, menus, active, setActive, onLogout, children }) {
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <img
  src="/logo-bps.png"
  alt="Logo BPS"
  className="logo-bps"
/>
          <span>ABSENSI PKL/MAGANG <br />BADAN PUSAT STATISTIK</span>
        </div>

        <div className="sidebar-user">
          <strong>{profile.nama_lengkap}</strong>
          <small>
            {profile.role === "admin"
              ? "Administrator"
              : profile.role === "kantor"
              ? "Petugas Kantor"
              : "Peserta PKL/Magang"}
          </small>
        </div>

        <nav className="sidebar-menu">
          {menus.map((menu) => (
            <button
              key={menu}
              className={active === menu ? "active" : ""}
              onClick={() => setActive(menu)}
            >
              {menu}
            </button>
          ))}
        </nav>

        <button className="logout-button" onClick={onLogout}>
          Keluar
        </button>
      </aside>

      <main className="main-content">
        <div className="page-content">{children}</div>
      </main>
    </div>
  );
}


function PageTitle({ title, description }) {
  return (
    <div className="page-title">
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
  );
}

function StatCard({ title, value }) {
  return (
    <div className="stat-card">
      <span>{title}</span>
      <h2>{value ?? 0}</h2>
    </div>
  );
}

/* =========================
   ADMIN
========================= */

function KelolaAdmin() {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [pesan, setPesan] = useState("");
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    nama_lengkap: "",
    email: "",
    password: "",
  });

  async function loadAdmins() {
    setLoading(true);
    setError("");

    try {
      const result = await callFunction({
        action: "list_admins",
      });
      setAdmins(result.admins || []);
    } catch (err) {
      setError(err.message || "Gagal mengambil daftar admin.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdmins();
  }, []);

  async function handleTambahAdmin(e) {
    e.preventDefault();
    setSaving(true);
    setPesan("");
    setError("");

    try {
      const result = await callFunction({
        action: "create_admin",
        nama_lengkap: form.nama_lengkap,
        email: form.email,
        password: form.password,
      });

      setPesan(result.message || "Admin berhasil ditambahkan.");
      setForm({
        nama_lengkap: "",
        email: "",
        password: "",
      });
      setShowForm(false);
      await loadAdmins();
    } catch (err) {
      setError(err.message || "Gagal menambahkan admin.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="content-card table-wrapper">
        <h2>Kelola Admin</h2>
        <p>Kelola akun administrator sistem absensi PKL/Magang BPS.</p>
      </div>

      {pesan && <div className="alert alert-success">{pesan}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="content-card table-wrapper table-container">
        <div className="section-header">
          <h3>Data Admin</h3>
          <button
            type="button"
            onClick={() => {
              setShowForm(!showForm);
              setPesan("");
              setError("");
            }}
          >
            {showForm ? "Tutup Form" : "+ Tambah Admin"}
          </button>
        </div>

        {showForm && (
          <div className="form-card">
            <h3>Tambah Admin Baru</h3>

            <form onSubmit={handleTambahAdmin}>
              <div className="form-group">
                <label>Nama Lengkap</label>
                <input
                  type="text"
                  value={form.nama_lengkap}
                  onChange={(e) =>
                    setForm({ ...form, nama_lengkap: e.target.value })
                  }
                  placeholder="Masukkan nama lengkap"
                  required
                />
              </div>

              <div className="form-group">
                <label>Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) =>
                    setForm({ ...form, email: e.target.value })
                  }
                  placeholder="Masukkan email"
                  required
                />
              </div>

              <div className="form-group">
                <label>Password</label>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                  placeholder="Minimal 8 karakter"
                  minLength={8}
                  required
                />
              </div>

              <button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan Admin"}
              </button>
            </form>
          </div>
        )}

        {loading ? (
          <p>Memuat data admin...</p>
        ) : admins.length === 0 ? (
          <p>Belum ada data admin.</p>
        ) : (
          <table>
  <thead>
    <tr>
      <th>No</th>
      <th>Nama Lengkap</th>
      <th>Email</th>
      <th>Role</th>
    </tr>
  </thead>

  <tbody>
    {admins.map((admin, index) => (
      <tr key={admin.id}>
        <td>{index + 1}</td>
        <td>{admin.nama_lengkap}</td>
        <td>{admin.email}</td>
        <td>Admin</td>
      </tr>
    ))}
  </tbody>
</table>
        )}
      </div>
    </div>
  );
}


function AdminDashboard({ profile, onLogout }) {
  const menus = [
    "Dashboard",
    "Data Peserta",
    "Kelola Admin",
    "Data Absensi",
    "Pengajuan Izin",
    "Logbook",
    "Laporan",
  ];

  const [active, setActive] = useState("Dashboard");

  return (
    <Layout
      title={active}
      profile={profile}
      menus={menus}
      active={active}
      setActive={setActive}
      onLogout={onLogout}
    >
      {active === "Dashboard" && <AdminHome />}
      {active === "Data Peserta" && <DataPeserta />}
      {active === "Kelola Admin" && <KelolaAdmin />}
      {active === "Data Absensi" && <DataAbsensi />}
      {active === "Pengajuan Izin" && (
        <AdminPengajuanIzin profile={profile} />
      )}
      {active === "Logbook" && <AdminLogbook />}
      {active === "Laporan" && <Laporan />}
    </Layout>
  );
}


function AdminHome() {
  const [stats, setStats] = useState({
    peserta: 0,
    hadir: 0,
    terlambat: 0,
    izin: 0,
    belumAbsen: 0,
    menunggu: 0,
  });

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    load();

    const interval = setInterval(load, 60000);
    return () => clearInterval(interval);
  }, []);

  async function load() {
    try {
      const tanggalHariIni = today();

      const [
        pesertaResult,
        absensiResult,
        izinResult,
        menungguResult,
      ] = await Promise.all([
        supabase
          .from("peserta")
          .select("id", { count: "exact" })
          .eq("status", "aktif"),

        supabase
          .from("absensi")
          .select("peserta_id, status, jam_masuk")
          .eq("tanggal", tanggalHariIni),

        supabase
          .from("pengajuan_izin")
          .select("peserta_id, jenis_izin")
          .eq("status", "disetujui")
          .lte("tanggal_mulai", tanggalHariIni)
          .gte("tanggal_selesai", tanggalHariIni),

        supabase
          .from("pengajuan_izin")
          .select("*", { count: "exact", head: true })
          .eq("status", "menunggu"),
      ]);

      if (pesertaResult.error) throw pesertaResult.error;
      if (absensiResult.error) throw absensiResult.error;
      if (izinResult.error) throw izinResult.error;
      if (menungguResult.error) throw menungguResult.error;

      const pesertaAktif = pesertaResult.data || [];
      const absensiHariIni = absensiResult.data || [];
      const izinHariIni = izinResult.data || [];

      const pesertaIzin = new Set(
        izinHariIni.map((item) => item.peserta_id)
      );

      const pesertaSudahAbsen = new Set(
        absensiHariIni
          .filter((item) => item.jam_masuk)
          .map((item) => item.peserta_id)
      );

      const hadir = absensiHariIni.filter(
        (item) => item.jam_masuk && item.status !== "terlambat"
      ).length;

      const terlambatTercatat = absensiHariIni.filter(
        (item) => item.jam_masuk && item.status === "terlambat"
      ).length;

      const pesertaBelumAbsen = pesertaAktif.filter(
        (peserta) =>
          !pesertaSudahAbsen.has(peserta.id) &&
          !pesertaIzin.has(peserta.id)
      ).length;

      const sudahLewat = sudahLewatBatasAbsen();

      setStats({
        peserta: pesertaResult.count || 0,
        hadir,
        terlambat:
          terlambatTercatat +
          (sudahLewat ? pesertaBelumAbsen : 0),
        izin: pesertaIzin.size,
        belumAbsen: sudahLewat ? 0 : pesertaBelumAbsen,
        menunggu: menungguResult.count || 0,
      });
    } catch (err) {
      console.error("Gagal memuat statistik:", err);
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <Loading />;

return (
  <>
    <div className="content-card welcome-card">
      <h3>Selamat datang di ABSENSI PKL/MAGANG BPS</h3>
      <p>
        Kelola peserta, absensi, izin, dan logbook
        melalui menu di samping.
      </p>
    </div>

    <PageTitle
      title="Dashboard Admin"
      description="Ringkasan aktivitas absensi PKL/Magang."
    />

    <div className="stats-grid">
      <StatCard title="Peserta Aktif" value={stats.peserta} />
      <StatCard title="Hadir Hari Ini" value={stats.hadir} />
      <StatCard title="Terlambat" value={stats.terlambat} />
      <StatCard title="Izin / Sakit" value={stats.izin} />
      <StatCard title="Belum Absen" value={stats.belumAbsen} />
      <StatCard title="Pengajuan Menunggu" value={stats.menunggu} />
    </div>
  </>
);
}
/* =========================
   DATA PESERTA
========================= */

function DataPeserta() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  // State reset password
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  const initialForm = {
    nama_lengkap: "",
    email: "",
    password: "",
    nomor_identitas: "",
    jenis_peserta: "siswa",
    asal_instansi: "",
    jurusan: "",
    tanggal_mulai: "",
    tanggal_selesai: "",
    status: "aktif",
  };

  const [form, setForm] = useState(initialForm);

  useEffect(() => {
    load();
  }, []);

  // Memuat data peserta
  async function load() {
    setLoading(true);

    const { data: peserta, error } = await supabase
      .from("peserta")
      .select("*, profiles(nama_lengkap,email)")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message);
    } else {
      setData(peserta || []);
    }

    setLoading(false);
  }

  // Menambahkan peserta
  async function save(e) {
    e.preventDefault();
    setMessage("");

    try {
      await callFunction({
        action: "create_participant",
        ...form,
      });

      setMessage("Akun peserta berhasil dibuat.");
      setForm(initialForm);
      setShowForm(false);
      load();
    } catch (err) {
      setMessage(err.message);
    }
  }

  // Mengubah status peserta
  async function updateStatus(id, status) {
    const { error } = await supabase
      .from("peserta")
      .update({ status })
      .eq("id", id);

    if (error) {
      setMessage(error.message);
    } else {
      setMessage("Status peserta berhasil diperbarui.");
      load();
    }
  }

  // Reset password peserta
  async function resetPasswordPeserta(e) {
    e.preventDefault();
    setMessage("");

    if (!resetTarget) return;

    if (resetPassword.length < 8) {
      setMessage("Password baru minimal 8 karakter.");
      return;
    }

    setResetLoading(true);

    try {
      await callFunction({
        action: "reset_participant_password",
        peserta_id: resetTarget.id,
        password_baru: resetPassword,
      });

      setMessage(
        `Password ${resetTarget.profiles?.nama_lengkap || "peserta"} berhasil diperbarui.`
      );

      setResetTarget(null);
      setResetPassword("");
    } catch (err) {
      setMessage(err.message || "Gagal mereset password.");
    } finally {
      setResetLoading(false);
    }
  }

  // Pencarian peserta
  const filtered = data.filter((item) => {
    const name = item.profiles?.nama_lengkap || "";

    return (
      name.toLowerCase().includes(search.toLowerCase()) ||
      String(item.nomor_identitas).includes(search)
    );
  });

  if (loading) return <Loading />;

  return (
    <>
      <PageTitle
        title="Data Peserta"
        description="Kelola akun peserta PKL/Magang."
      />

      <ErrorMessage>{message}</ErrorMessage>

      {/* TOOLBAR */}
      <div className="toolbar">
        <input
          placeholder="Cari nama atau NIS/NIM..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <button onClick={() => setShowForm(!showForm)}>
          {showForm ? "Tutup Form" : "+ Tambah Peserta"}
        </button>
      </div>

      {/* FORM TAMBAH PESERTA */}
      {showForm && (
        <form className="content-card form-grid" onSubmit={save}>
          <h3>Tambah Peserta</h3>

          <label>Nama Lengkap</label>
          <input
            required
            value={form.nama_lengkap}
            onChange={(e) =>
              setForm({ ...form, nama_lengkap: e.target.value })
            }
          />

          <label>Email</label>
          <input
            type="email"
            required
            value={form.email}
            onChange={(e) =>
              setForm({ ...form, email: e.target.value })
            }
          />

          <label>Password</label>
          <input
            type="password"
            minLength="8"
            required
            value={form.password}
            onChange={(e) =>
              setForm({ ...form, password: e.target.value })
            }
          />

          <label>NIS/NIM</label>
          <input
            required
            value={form.nomor_identitas}
            onChange={(e) =>
              setForm({ ...form, nomor_identitas: e.target.value })
            }
          />

          <label>Jenis Peserta</label>
          <select
            value={form.jenis_peserta}
            onChange={(e) =>
              setForm({ ...form, jenis_peserta: e.target.value })
            }
          >
            <option value="siswa">Siswa</option>
            <option value="mahasiswa">Mahasiswa</option>
          </select>

          <label>Asal Instansi</label>
          <input
            required
            value={form.asal_instansi}
            onChange={(e) =>
              setForm({ ...form, asal_instansi: e.target.value })
            }
          />

          <label>Jurusan</label>
          <input
            value={form.jurusan}
            onChange={(e) =>
              setForm({ ...form, jurusan: e.target.value })
            }
          />

          <label>Tanggal Mulai</label>
          <input
            type="date"
            required
            value={form.tanggal_mulai}
            onChange={(e) =>
              setForm({ ...form, tanggal_mulai: e.target.value })
            }
          />

          <label>Tanggal Selesai</label>
          <input
            type="date"
            required
            value={form.tanggal_selesai}
            onChange={(e) =>
              setForm({ ...form, tanggal_selesai: e.target.value })
            }
          />

          <button type="submit">Simpan Peserta</button>
        </form>
      )}

      {/* FORM RESET PASSWORD */}
      {resetTarget && (
        <form
          className="content-card form-grid"
          onSubmit={resetPasswordPeserta}
        >
          <h3>Reset Password Peserta</h3>

          <p>
            Peserta:{" "}
            <strong>
              {resetTarget.profiles?.nama_lengkap || "-"}
            </strong>
          </p>

          <label>Password Baru</label>
          <input
            type="password"
            minLength="8"
            required
            autoComplete="new-password"
            placeholder="Masukkan password baru"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
          />

          <div className="report-button-group">
            <button type="submit" disabled={resetLoading}>
              {resetLoading
                ? "Menyimpan..."
                : "Simpan Password Baru"}
            </button>

            <button
              type="button"
              onClick={() => {
                setResetTarget(null);
                setResetPassword("");
              }}
              disabled={resetLoading}
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* TABEL DATA PESERTA */}
      <div className="content-card table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Nama</th>
              <th>NIS/NIM</th>
              <th>Jenis</th>
              <th>Instansi</th>
              <th>Periode</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>

          <tbody>
            {filtered.map((item) => (
              <tr key={item.id}>
                <td>
                  {item.profiles?.nama_lengkap || "-"}
                </td>

                <td>{item.nomor_identitas}</td>

                <td>{item.jenis_peserta}</td>

                <td>{item.asal_instansi}</td>

                <td>
                  {formatDate(item.tanggal_mulai)} -{" "}
                  {formatDate(item.tanggal_selesai)}
                </td>

                <td>{item.status}</td>

                <td>
                  <select
                    value={item.status}
                    onChange={(e) =>
                      updateStatus(item.id, e.target.value)
                    }
                  >
                    <option value="aktif">Aktif</option>
                    <option value="selesai">Selesai</option>
                    <option value="nonaktif">Nonaktif</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(item);
                      setResetPassword("");
                    }}
                    style={{ marginTop: "6px" }}
                  >
                    Reset Password
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {filtered.length === 0 && (
          <Empty>Peserta tidak ditemukan.</Empty>
        )}
      </div>
    </>
  );
}
/* =========================
   DATA ABSENSI
========================= */

function DataAbsensi() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [tanggal, setTanggal] = useState(today());

  useEffect(() => {
    load();
  }, [tanggal]);

async function load() {
  setLoading(true);
  setMessage("");

  try {
    const [absensiResult, izinResult, pesertaResult] = await Promise.all([
      supabase
        .from("absensi")
        .select("*, peserta(nomor_identitas, profiles(nama_lengkap))")
        .eq("tanggal", tanggal)
        .order("jam_masuk", { ascending: true }),

      supabase
        .from("pengajuan_izin")
        .select("*, peserta(nomor_identitas, profiles(nama_lengkap))")
        .eq("status", "disetujui")
        .lte("tanggal_mulai", tanggal)
        .gte("tanggal_selesai", tanggal),

      supabase
        .from("peserta")
        .select("id, nomor_identitas, tanggal_mulai, tanggal_selesai, profiles(nama_lengkap)")
        .eq("status", "aktif"),
    ]);

    if (absensiResult.error) throw absensiResult.error;
    if (izinResult.error) throw izinResult.error;
    if (pesertaResult.error) throw pesertaResult.error;

    const absensiRows = absensiResult.data || [];
    const izinRows = izinResult.data || [];
    const pesertaRows = pesertaResult.data || [];

    const pesertaSudahAda = new Set([
      ...absensiRows.map((item) => item.peserta_id),
      ...izinRows.map((item) => item.peserta_id),
    ]);

    const dataGabungan = [
      ...absensiRows.map((item) => ({
        ...item,
        nama: item.peserta?.profiles?.nama_lengkap || "-",
        nomor: item.peserta?.nomor_identitas || "-",
        tampilan_status: item.status,
      })),

      ...izinRows.map((item) => ({
        id: `izin-${item.id}`,
        peserta_id: item.peserta_id,
        tanggal,
        jam_masuk: null,
        jam_pulang: null,
        nama: item.peserta?.profiles?.nama_lengkap || "-",
        nomor: item.peserta?.nomor_identitas || "-",
        tampilan_status: item.jenis_izin,
      })),
    ];

    const hari = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
    const hariKerja = hari !== 0 && hari !== 6;
    const tanggalHariIni = today();

    const bolehHitungAlpha =
      tanggal <= tanggalHariIni &&
      hariKerja &&
      (tanggal < tanggalHariIni || sudahLewatBatasAbsen());

    if (bolehHitungAlpha) {
      const pesertaBelumAbsen = pesertaRows
        .filter(
          (item) =>
            tanggal >= item.tanggal_mulai &&
            tanggal <= item.tanggal_selesai &&
            !pesertaSudahAda.has(item.id)
        )
        .map((item) => ({
          id: `alpha-${item.id}-${tanggal}`,
          peserta_id: item.id,
          tanggal,
          jam_masuk: null,
          jam_pulang: null,
          nama: item.profiles?.nama_lengkap || "-",
          nomor: item.nomor_identitas || "-",
          tampilan_status: "alpha",
        }));

      dataGabungan.push(...pesertaBelumAbsen);
    }

    setData(dataGabungan);
  } catch (err) {
    setMessage(err.message || "Gagal memuat data absensi.");
  } finally {
    setLoading(false);
  }
}


  if (loading) return <Loading />;

  return (
    <>
      <PageTitle
        title="Data Absensi"
        description="Data kehadiran seluruh peserta PKL/Magang."
      />

      <ErrorMessage>{message}</ErrorMessage>

      <div className="toolbar">
        <label>Pilih Tanggal</label>
        <input
          type="date"
          value={tanggal}
          onChange={(e) => setTanggal(e.target.value)}
        />
        <button onClick={load}>Muat Ulang</button>
      </div>

      <div className="content-card table-wrapper">
        <table>
          <thead>
            <tr>
              <th>No.</th>
              <th>Nama</th>
              <th>NIS/NIM</th>
              <th>Tanggal</th>
              <th>Jam Masuk</th>
              <th>Jam Pulang</th>
              <th>Status</th>
              <th>Keterangan</th>
            </tr>
          </thead>
          <tbody>
            {data.map((item, index) => (
              <tr key={item.id}>
                <td>{index + 1}</td>
                <td>{item.nama}</td>
                <td>{item.nomor}</td>
                <td>{formatDate(item.tanggal)}</td>
                <td>{formatTime(item.jam_masuk)}</td>
                <td>{formatTime(item.jam_pulang)}</td>
                <td>{item.tampilan_status || "-"}</td>
                <td>{getKeterangan(item.tampilan_status)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {data.length === 0 && (
          <Empty>Belum ada data absensi pada tanggal ini.</Empty>
        )}
      </div>
    </>
  );
}

function Laporan() {
  const [tanggalMulai, setTanggalMulai] = useState(today());
  const [tanggalSelesai, setTanggalSelesai] = useState(today());
  const [pesertaId, setPesertaId] = useState("");

  const [daftarPeserta, setDaftarPeserta] = useState([]);
  const [data, setData] = useState([]);
  const [printData, setPrintData] = useState([]);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Memuat daftar peserta
  useEffect(() => {
    async function loadPeserta() {
      const { data: rows, error } = await supabase
        .from("peserta")
        .select(`
          id,
          nomor_identitas,
          jenis_peserta,
          asal_instansi,
          jurusan,
          tanggal_mulai,
          tanggal_selesai,
          profiles(nama_lengkap)
        `)
        .order("created_at", { ascending: false });

      if (error) {
        setMessage(error.message);
        return;
      }

      setDaftarPeserta(rows || []);
    }

    loadPeserta();
  }, []);

  // Mencetak PDF setelah data selesai disiapkan
  useEffect(() => {
    if (!printData.length) return;

    const timer = setTimeout(() => {
      window.print();
      setPrintData([]);
    }, 500);

    return () => clearTimeout(timer);
  }, [printData]);

  // Memuat laporan berdasarkan peserta dan tanggal
  async function load() {
    setLoading(true);
    setMessage("");

    try {
      if (!tanggalMulai || !tanggalSelesai) {
        throw new Error("Pilih tanggal mulai dan tanggal selesai.");
      }

      if (tanggalSelesai < tanggalMulai) {
        throw new Error(
          "Tanggal selesai tidak boleh sebelum tanggal mulai."
        );
      }

      const tanggalHariIni = today();

      const pesertaTerpilih = pesertaId
        ? daftarPeserta.filter((p) => p.id === pesertaId)
        : daftarPeserta;

      if (!pesertaTerpilih.length) {
        throw new Error("Belum ada data peserta.");
      }

      const ids = pesertaTerpilih.map((p) => p.id);

      const [absensiResult, izinResult] = await Promise.all([
        supabase
          .from("absensi")
          .select("peserta_id, tanggal, jam_masuk, jam_pulang, status")
          .in("peserta_id", ids)
          .gte("tanggal", tanggalMulai)
          .lte("tanggal", tanggalSelesai),

        supabase
          .from("pengajuan_izin")
          .select("peserta_id, jenis_izin, tanggal_mulai, tanggal_selesai")
          .in("peserta_id", ids)
          .eq("status", "disetujui")
          .lte("tanggal_mulai", tanggalSelesai)
          .gte("tanggal_selesai", tanggalMulai),
      ]);

      if (absensiResult.error) throw absensiResult.error;
      if (izinResult.error) throw izinResult.error;

      const absensiRows = absensiResult.data || [];
      const izinRows = izinResult.data || [];

      const hasil = [];

      pesertaTerpilih.forEach((peserta) => {
        const mulai = [
          tanggalMulai,
          peserta.tanggal_mulai,
        ].reduce((a, b) => (a > b ? a : b));

        const selesaiPKL =
          peserta.tanggal_selesai || tanggalHariIni;

        const selesai = [
          tanggalSelesai,
          selesaiPKL,
          tanggalHariIni,
        ].reduce((a, b) => (a < b ? a : b));

        if (mulai > selesai) return;

        const absensiPeserta = absensiRows.filter(
          (item) => item.peserta_id === peserta.id
        );

        const izinPeserta = izinRows.filter(
          (item) => item.peserta_id === peserta.id
        );

        const cursor = new Date(`${mulai}T00:00:00Z`);

        while (cursor.toISOString().slice(0, 10) <= selesai) {
          const tanggal = cursor.toISOString().slice(0, 10);
          const hari = cursor.getUTCDay();

          if (hari !== 0 && hari !== 6) {
            const absensiHariIni = absensiPeserta.find(
              (item) => item.tanggal === tanggal
            );

            const izinHariIni = izinPeserta.find(
              (item) =>
                tanggal >= item.tanggal_mulai &&
                tanggal <= item.tanggal_selesai
            );

            let status = "alpha";
            let jamMasuk = null;
            let jamPulang = null;

            if (absensiHariIni) {
              status = absensiHariIni.status;
              jamMasuk = absensiHariIni.jam_masuk;
              jamPulang = absensiHariIni.jam_pulang;
            } else if (izinHariIni) {
              status = izinHariIni.jenis_izin;
            }

            hasil.push({
              id: `laporan-${peserta.id}-${tanggal}`,
              peserta_id: peserta.id,
              peserta: {
                nomor_identitas: peserta.nomor_identitas,
                profiles: {
                  nama_lengkap:
                    peserta.profiles?.nama_lengkap || "-",
                },
              },
              tanggal,
              jam_masuk: jamMasuk,
              jam_pulang: jamPulang,
              status,
            });
          }

          cursor.setUTCDate(cursor.getUTCDate() + 1);
        }
      });

      hasil.sort((a, b) => b.tanggal.localeCompare(a.tanggal));

      setData(hasil);

      if (!hasil.length) {
        setMessage("Tidak ada data laporan pada periode tersebut.");
      }
    } catch (err) {
      setMessage(err.message || "Gagal memuat laporan.");
      setData([]);
    } finally {
      setLoading(false);
    }
  }

  // Export CSV
  function exportCSV() {
    if (!data.length) {
      setMessage("Tampilkan laporan terlebih dahulu sebelum export.");
      return;
    }

    const namaPeserta = pesertaId
      ? daftarPeserta.find((p) => p.id === pesertaId)
          ?.profiles?.nama_lengkap || "peserta"
      : "semua-peserta";

    const headers = [
      "No.",
      "Tanggal",
      "Nama Peserta",
      "NIS/NIM",
      "Jam Masuk",
      "Jam Pulang",
      "Status Kehadiran",
    ];

    const rows = data.map((item, index) => [
      index + 1,
      item.tanggal,
      item.peserta?.profiles?.nama_lengkap || "-",
      item.peserta?.nomor_identitas || "-",
      formatTime(item.jam_masuk),
      formatTime(item.jam_pulang),
      item.status || "-",
    ]);

    const escapeCSV = (value) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = [
      ["LAPORAN ABSENSI PKL / MAGANG BPS"],
      [`Periode: ${tanggalMulai} s.d. ${tanggalSelesai}`],
      [`Peserta: ${namaPeserta}`],
      [`Total data: ${data.length}`],
      [],
      headers,
      ...rows,
    ]
      .map((row) => row.map(escapeCSV).join(";"))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `laporan-${namaPeserta}-${tanggalMulai}-${tanggalSelesai}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  }

  // Export PDF berdasarkan periode yang dipilih
  async function exportPDF() {
    setLoading(true);
    setMessage("");
    setPrintData([]);

    try {
      if (!tanggalMulai || !tanggalSelesai) {
        throw new Error("Pilih tanggal mulai dan tanggal selesai.");
      }

      if (tanggalSelesai < tanggalMulai) {
        throw new Error(
          "Tanggal selesai tidak boleh sebelum tanggal mulai."
        );
      }

      const tanggalHariIni = today();

      const pesertaTerpilih = pesertaId
        ? daftarPeserta.filter((p) => p.id === pesertaId)
        : daftarPeserta;

      if (!pesertaTerpilih.length) {
        throw new Error("Belum ada data peserta.");
      }

      const ids = pesertaTerpilih.map((p) => p.id);

      const [absensiResult, izinResult] = await Promise.all([
        supabase
          .from("absensi")
          .select("peserta_id, tanggal, status")
          .in("peserta_id", ids)
          .gte("tanggal", tanggalMulai)
          .lte("tanggal", tanggalSelesai),

        supabase
          .from("pengajuan_izin")
          .select(`
            peserta_id,
            jenis_izin,
            tanggal_mulai,
            tanggal_selesai,
            status
          `)
          .in("peserta_id", ids)
          .eq("status", "disetujui")
          .lte("tanggal_mulai", tanggalSelesai)
          .gte("tanggal_selesai", tanggalMulai),
      ]);

      if (absensiResult.error) throw absensiResult.error;
      if (izinResult.error) throw izinResult.error;

      const absensiRows = absensiResult.data || [];
      const izinRows = izinResult.data || [];

      const hasil = pesertaTerpilih.map((p) => {
        const mulai = [
          tanggalMulai,
          p.tanggal_mulai,
        ].reduce((a, b) => (a > b ? a : b));

        const selesaiPKL =
          p.tanggal_selesai || tanggalHariIni;

        const selesai = [
          tanggalSelesai,
          selesaiPKL,
          tanggalHariIni,
        ].reduce((a, b) => (a < b ? a : b));

        const rekap = {
          hadir: 0,
          terlambat: 0,
          izin: 0,
          sakit: 0,
          alpha: 0,
        };

        const absensiPeserta = absensiRows.filter(
          (a) => a.peserta_id === p.id
        );

        const izinPeserta = izinRows.filter(
          (i) => i.peserta_id === p.id
        );

        const absensiMap = new Map(
          absensiPeserta.map((a) => [a.tanggal, a.status])
        );

        if (mulai <= selesai) {
          const cursor = new Date(`${mulai}T00:00:00Z`);

          while (cursor.toISOString().slice(0, 10) <= selesai) {
            const tanggal = cursor.toISOString().slice(0, 10);
            const hari = cursor.getUTCDay();

            if (hari !== 0 && hari !== 6) {
              const statusAbsensi = absensiMap.get(tanggal);

              if (statusAbsensi === "hadir") {
                rekap.hadir++;
              } else if (statusAbsensi === "terlambat") {
                rekap.terlambat++;
              } else {
                const pengajuan = izinPeserta.find(
                  (i) =>
                    i.tanggal_mulai <= tanggal &&
                    i.tanggal_selesai >= tanggal
                );

                if (pengajuan?.jenis_izin === "izin") {
                  rekap.izin++;
                } else if (pengajuan?.jenis_izin === "sakit") {
                  rekap.sakit++;
                } else {
                  rekap.alpha++;
                }
              }
            }

            cursor.setUTCDate(cursor.getUTCDate() + 1);
          }
        }

        return {
          id: p.id,
          nama: p.profiles?.nama_lengkap || "-",
          nomor: p.nomor_identitas || "-",
          jenis: p.jenis_peserta || "-",
          instansi: p.asal_instansi || "-",
          jurusan: p.jurusan || "-",
          periode:
            mulai <= selesai
              ? `${formatDate(mulai)} - ${formatDate(selesai)}`
              : "Di luar periode PKL",
          ...rekap,
        };
      });

      setPrintData(hasil);
    } catch (err) {
      setMessage(err.message || "Gagal membuat laporan PDF.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="no-print">
        <PageTitle
          title="Laporan Absensi"
          description="Lihat dan ekspor laporan absensi peserta."
        />

        <ErrorMessage>{message}</ErrorMessage>

        <div className="content-card report-filter-card">
          <div className="report-filter-grid">
            <div className="report-field report-participant">
              <label>Pilih Peserta</label>

              <select
                value={pesertaId}
                onChange={(e) => setPesertaId(e.target.value)}
              >
                <option value="">Semua Peserta</option>

                {daftarPeserta.map((peserta) => (
                  <option key={peserta.id} value={peserta.id}>
                    {peserta.profiles?.nama_lengkap || "Tanpa Nama"} -{" "}
                    {peserta.nomor_identitas || "-"}
                  </option>
                ))}
              </select>
            </div>

            <div className="report-field">
              <label>Tanggal Mulai</label>
              <input
                type="date"
                value={tanggalMulai}
                onChange={(e) => setTanggalMulai(e.target.value)}
              />
            </div>

            <div className="report-field">
              <label>Tanggal Selesai</label>
              <input
                type="date"
                value={tanggalSelesai}
                onChange={(e) => setTanggalSelesai(e.target.value)}
              />
            </div>
          </div>

          <div className="report-button-group">
            <button onClick={load} disabled={loading}>
              {loading ? "Memuat..." : "Tampilkan Laporan"}
            </button>

            <button onClick={exportPDF} disabled={loading}>
              {loading ? "Menyiapkan..." : "Export PDF"}
            </button>

            <button onClick={exportCSV} disabled={loading || !data.length}>
              Export CSV
            </button>
          </div>

          <div className="content-card table-wrapper report-table-section">
            <h3>Data Laporan Absensi</h3>

            <table>
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>NIS/NIM</th>
                  <th>Tanggal</th>
                  <th>Jam Masuk</th>
                  <th>Jam Pulang</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {data.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.peserta?.profiles?.nama_lengkap || "-"}
                    </td>
                    <td>{item.peserta?.nomor_identitas || "-"}</td>
                    <td>{formatDate(item.tanggal)}</td>
                    <td>{formatTime(item.jam_masuk)}</td>
                    <td>{formatTime(item.jam_pulang)}</td>
                    <td>{item.status || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!data.length && (
              <Empty>Belum ada laporan yang ditampilkan.</Empty>
            )}
          </div>
        </div>
      </div>

      {/* Tampilan khusus PDF */}
      <div className="print-area">
        <div className="print-report">
          <div className="print-header">
            <h2>LAPORAN REKAPITULASI ABSENSI</h2>
            <h3>PKL / MAGANG BPS</h3>
            <p>
              Periode {formatDate(tanggalMulai)} sampai{" "}
              {formatDate(tanggalSelesai)}
            </p>
          </div>

          <table className="print-summary">
            <thead>
              <tr>
                <th>No.</th>
                <th>Nama</th>
                <th>NIS/NIM</th>
                <th>Jenis</th>
                <th>Instansi</th>
                <th>Hadir</th>
                <th>Terlambat</th>
                <th>Izin</th>
                <th>Sakit</th>
                <th>Alpha</th>
              </tr>
            </thead>

            <tbody>
              {printData.map((p, index) => (
                <tr key={p.id}>
                  <td>{index + 1}</td>
                  <td>{p.nama}</td>
                  <td>{p.nomor}</td>
                  <td>{p.jenis}</td>
                  <td>{p.instansi}</td>
                  <td>{p.hadir}</td>
                  <td>{p.terlambat}</td>
                  <td>{p.izin}</td>
                  <td>{p.sakit}</td>
                  <td>{p.alpha}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="print-signature">
            <p>Mengetahui,</p>
            <p>Pembimbing PKL</p>
            <div className="signature-space"></div>
            <p>(........................................)</p>
          </div>
        </div>
      </div>
    </>
  );
}

  /* =========================
    PENGAJUAN IZIN ADMIN
  ========================= */

  function AdminPengajuanIzin({ profile }) {
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState("");
    const [notes, setNotes] = useState({});
    const [processingId, setProcessingId] = useState(null);

    useEffect(() => {
      load();
    }, []);

    async function load() {
      setLoading(true);
      setMessage("");

      const { data: rows, error } = await supabase
        .from("pengajuan_izin")
        .select("*, peserta(nomor_identitas, profiles(nama_lengkap))")
        .order("created_at", { ascending: false });

      if (error) {
        setMessage("Gagal memuat pengajuan: " + error.message);
      } else {
        setData(rows || []);

        // Tampilkan catatan yang sudah tersimpan
        const savedNotes = {};
        (rows || []).forEach((item) => {
          savedNotes[item.id] = item.catatan_admin || "";
        });

        setNotes(savedNotes);
      }

      setLoading(false);
    }

    async function process(id, status) {
      if (processingId) return;

      setMessage("");

      if (!profile?.id) {
        setMessage("Data admin tidak ditemukan. Silakan login ulang.");
        return;
      }

      setProcessingId(id);

      const catatan = (notes[id] || "").trim();

      const { error } = await supabase
        .from("pengajuan_izin")
        .update({
          status: status,
          catatan_admin: catatan || null,
          diproses_oleh: profile.id,
        })
        .eq("id", id)
        .eq("status", "menunggu")
        .select();

      if (error) {
        setMessage("Gagal memproses pengajuan: " + error.message);
      } else {
        setMessage(
          status === "disetujui"
            ? "Pengajuan berhasil disetujui."
            : "Pengajuan berhasil ditolak."
        );

        await load();
      }

      setProcessingId(null);
    }

    if (loading) return <Loading />;

    return (
      <>
        <PageTitle
          title="Pengajuan Izin"
          description="Periksa dan proses pengajuan peserta."
        />

        <ErrorMessage>{message}</ErrorMessage>

        <div className="content-card table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Peserta</th>
                <th>Jenis</th>
                <th>Periode</th>
                <th>Alasan</th>
                <th>Status</th>
                <th>Catatan Admin</th>
                <th>Aksi</th>
              </tr>
            </thead>

            <tbody>
              {data.map((item) => (
                <tr key={item.id}>
                  <td>
                    {item.peserta?.profiles?.nama_lengkap || "-"}
                    <br />
                    {item.peserta?.nomor_identitas || "-"}
                  </td>

                  <td>{item.jenis_izin}</td>

                  <td>
                    {formatDate(item.tanggal_mulai)} -{" "}
                    {formatDate(item.tanggal_selesai)}
                  </td>

                  <td>{item.alasan}</td>

                  <td>{item.status}</td>

                  <td>
                    {item.status === "menunggu" ? (
                      <textarea
                        placeholder="Tulis catatan admin..."
                        value={notes[item.id] ?? ""}
                        onChange={(e) =>
                          setNotes((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                      />
                    ) : (
                      item.catatan_admin || "-"
                    )}
                  </td>

                  <td>
                    {item.status === "menunggu" ? (
                      <div className="action-buttons">
                        <button
                          disabled={processingId !== null}
                          onClick={() => process(item.id, "disetujui")}
                        >
                          {processingId === item.id
                            ? "Memproses..."
                            : "Setujui"}
                        </button>

                        <button
                          disabled={processingId !== null}
                          onClick={() => process(item.id, "ditolak")}
                        >
                          {processingId === item.id
                            ? "Memproses..."
                            : "Tolak"}
                        </button>
                      </div>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!data.length && <Empty />}
        </div>
      </>
    );
  }


  /* =========================
    LOGBOOK ADMIN
  ========================= */

  function LogbookModal({ item, onClose, onSave }) {
    const [form, setForm] = useState({
      tanggal: item.tanggal || today(),
      kegiatan: item.kegiatan || "",
      hasil_pekerjaan: item.hasil_pekerjaan || "",
      kendala: item.kendala || "",
    });
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState("");

    async function submit(e) {
      e.preventDefault();
      setSaving(true);
      setMessage("");

      try {
        await onSave(item.id, form);
        onClose();
      } catch (err) {
        setMessage(err.message || "Gagal memperbarui logbook.");
      } finally {
        setSaving(false);
      }
    }

    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="logbook-modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h3>Edit Logbook</h3>
            <button type="button" className="modal-close" onClick={onClose}>
              ×
            </button>
          </div>

          <form className="form-grid" onSubmit={submit}>
            <ErrorMessage>{message}</ErrorMessage>

            <label>Tanggal</label>
            <input
              type="date"
              required
              value={form.tanggal}
              onChange={(e) =>
                setForm({ ...form, tanggal: e.target.value })
              }
            />

            <label>Kegiatan</label>
            <textarea
              required
              rows="4"
              value={form.kegiatan}
              onChange={(e) =>
                setForm({ ...form, kegiatan: e.target.value })
              }
            />

            <label>Hasil Pekerjaan</label>
            <textarea
              rows="3"
              value={form.hasil_pekerjaan}
              onChange={(e) =>
                setForm({ ...form, hasil_pekerjaan: e.target.value })
              }
            />

            <label>Kendala</label>
            <textarea
              rows="3"
              value={form.kendala}
              onChange={(e) =>
                setForm({ ...form, kendala: e.target.value })
              }
            />

            <div className="modal-actions">
              <button type="button" className="cancel-button" onClick={onClose}>
                Batal
              </button>
              <button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  function AdminLogbook() {
    const [logbook, setLogbook] = useState([]);
    const [loading, setLoading] = useState(true);

    const [searchNama, setSearchNama] = useState("");
    const [tanggalMulai, setTanggalMulai] = useState("");
    const [tanggalAkhir, setTanggalAkhir] = useState("");

    // Ambil data logbook
    const fetchLogbook = async () => {
      setLoading(true);

      const { data, error } = await supabase
        .from("logbook")
        .select(`
          *,
          peserta (
            nomor_identitas,
            profiles (nama_lengkap)
          )
        `)
        .order("tanggal", { ascending: false });

      if (error) {
        console.error("Gagal mengambil logbook:", error);
        alert("Gagal mengambil data logbook.");
      } else {
        setLogbook(data || []);
      }

      setLoading(false);
    };

    useEffect(() => {
      fetchLogbook();
    }, []);

    // Filter data berdasarkan nama dan tanggal
    const filteredLogbook = logbook.filter((item) => {
      const nama =
        item.peserta?.profiles?.nama_lengkap?.toLowerCase() || "";

      const cocokNama = nama.includes(searchNama.toLowerCase());

      const cocokTanggalMulai =
        !tanggalMulai || item.tanggal >= tanggalMulai;

      const cocokTanggalAkhir =
        !tanggalAkhir || item.tanggal <= tanggalAkhir;

      return cocokNama && cocokTanggalMulai && cocokTanggalAkhir;
    });

    // Export PDF
    const exportPDF = () => {
      if (filteredLogbook.length === 0) {
        alert("Tidak ada data logbook untuk diexport.");
        return;
      }

      document.body.classList.add("printing-logbook");

      window.print();

      setTimeout(() => {
        document.body.classList.remove("printing-logbook");
      }, 500);
    };

    // Hapus logbook
    const hapusLogbook = async (id) => {
      const konfirmasi = window.confirm(
        "Yakin ingin menghapus data logbook ini?"
      );

      if (!konfirmasi) return;

      const { error } = await supabase
        .from("logbook")
        .delete()
        .eq("id", id);

      if (error) {
        alert("Gagal menghapus logbook.");
        console.error(error);
        return;
      }

      alert("Data logbook berhasil dihapus.");
      fetchLogbook();
    };

    return (
      <div className="admin-content">
        <div className="page-header no-print">
          <div>
            <h2>Logbook Peserta</h2>
            <p>Kelola dan pantau kegiatan harian peserta PKL/Magang.</p>
          </div>
        </div>

        {/* FILTER */}
        <div className="logbook-filter no-print">
          <input
            type="text"
            placeholder="Cari nama peserta..."
            value={searchNama}
            onChange={(e) => setSearchNama(e.target.value)}
          />

          <input
            type="date"
            value={tanggalMulai}
            onChange={(e) => setTanggalMulai(e.target.value)}
          />

          <input
            type="date"
            value={tanggalAkhir}
            onChange={(e) => setTanggalAkhir(e.target.value)}
          />

          <button
            type="button"
            className="btn-export"
            onClick={exportPDF}
          >
            Export PDF
          </button>
        </div>

        {/* AREA YANG DICETAK */}
        <div className="logbook-print-area">
          <div className="logbook-print-title">
            <h2>LAPORAN LOGBOOK PESERTA PKL/MAGANG BPS</h2>

            <p>
              {tanggalMulai || tanggalAkhir
                ? `Periode: ${tanggalMulai || "-"} s.d. ${tanggalAkhir || "-"}`
                : "Seluruh Periode"}
            </p>

            {searchNama && <p>Nama Peserta: {searchNama}</p>}
          </div>

          {loading ? (
            <p>Memuat data logbook...</p>
          ) : (
            <div className="content-card table-wrapper table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Nama Peserta</th>
                    <th>NIS/NIM</th>
                    <th>Tanggal</th>
                    <th>Kegiatan</th>
                    <th>Hasil Pekerjaan</th>
                    <th>Kendala</th>
                    <th className="no-print">Aksi</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredLogbook.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="empty-data">
                        Belum ada data logbook.
                      </td>
                    </tr>
                  ) : (
                    filteredLogbook.map((item, index) => (
                      <tr key={item.id}>
                        <td>{index + 1}</td>

                        <td>
                          {item.peserta?.profiles?.nama_lengkap || "-"}
                        </td>

                        <td>
                          {item.peserta?.nomor_identitas || "-"}
                        </td>

                        <td>{item.tanggal || "-"}</td>

                        <td>{item.kegiatan || "-"}</td>

                        <td>{item.hasil_pekerjaan || "-"}</td>

                        <td>{item.kendala || "-"}</td>

                        <td className="no-print">
                          <button
                            type="button"
                            className="btn-delete"
                            onClick={() => hapusLogbook(item.id)}
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* =========================
    DASHBOARD PESERTA
  ========================= */
  function ParticipantDashboard({ profile, onLogout }) {
    const menus = [
      "Dashboard",
      "Profil",
      "Riwayat Absensi",
      "Logbook",
      "Pengajuan Izin",
      
      "Nonaktifkan Akun",
    ];

    const [active, setActive] = useState("Dashboard");

    return (
      <Layout
        title={active}
        profile={profile}
        menus={menus}
        active={active}
        setActive={setActive}
        onLogout={onLogout}
      >
        {active === "Dashboard" && <ParticipantHome profile={profile} />}

        {active === "Riwayat Absensi" && (
          <RiwayatAbsensi profile={profile} />
        )}

        {active === "Logbook" && <LogbookPeserta profile={profile} />}

        {active === "Pengajuan Izin" && (
          <PengajuanIzinPeserta profile={profile} />
        )}

        {active === "Profil" && <ParticipantProfile profile={profile} />}

        {active === "Nonaktifkan Akun" && (
          <NonaktifkanAkun profile={profile} onLogout={onLogout} />
        )}
      </Layout>
    );
  }

  /* =========================
    DATA PESERTA
  ========================= */

  async function getPeserta(profileId) {
    return supabase
      .from("peserta")
      .select("*")
      .eq("profile_id", profileId)
      .single();
  }

  /* =========================
    RIWAYAT ABSENSI PESERTA
  ========================= */

  function RiwayatAbsensi({ profile }) {
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState("");

    useEffect(() => {
      load();
    }, [profile.id]);

  async function load() {
    setLoading(true);
    setMessage("");

    try {
      const { data: peserta, error: pesertaError } =
        await getPeserta(profile.id);

      if (pesertaError) throw pesertaError;

      const [absensiResult, izinResult] = await Promise.all([
        supabase
          .from("absensi")
          .select("*")
          .eq("peserta_id", peserta.id)
          .order("tanggal", { ascending: false }),

        supabase
          .from("pengajuan_izin")
          .select("*")
          .eq("peserta_id", peserta.id)
          .eq("status", "disetujui")
          .order("tanggal_mulai", { ascending: false }),
      ]);

      if (absensiResult.error) throw absensiResult.error;
      if (izinResult.error) throw izinResult.error;

      const absensiRows = absensiResult.data || [];
      const izinRows = izinResult.data || [];

      const tanggalHariIni = today();
      const tanggalMulai = peserta.tanggal_mulai;
      const tanggalSelesai = peserta.tanggal_selesai;

      const tanggalAkhir =
        tanggalSelesai && tanggalSelesai < tanggalHariIni
          ? tanggalSelesai
          : tanggalHariIni;

      const hasil = [];
      const cursor = new Date(`${tanggalMulai}T00:00:00Z`);

      while (cursor.toISOString().slice(0, 10) <= tanggalAkhir) {
        const tanggal = cursor.toISOString().slice(0, 10);
        const hari = cursor.getUTCDay();

        // Lewati Sabtu dan Minggu
        if (hari !== 0 && hari !== 6) {
          const absensiHariIni = absensiRows.find(
            (item) => item.tanggal === tanggal
          );

          const izinHariIni = izinRows.find(
            (item) =>
              tanggal >= item.tanggal_mulai &&
              tanggal <= item.tanggal_selesai
          );

          if (absensiHariIni) {
            hasil.push(absensiHariIni);
          } else if (izinHariIni) {
            hasil.push({
              id: `izin-${izinHariIni.id}-${tanggal}`,
              tanggal,
              jam_masuk: null,
              jam_pulang: null,
              status: izinHariIni.jenis_izin,
            });
          } else if (
            tanggal < tanggalHariIni ||
            (tanggal === tanggalHariIni && sudahLewatBatasAbsen())
          ) {
            hasil.push({
              id: `alpha-${peserta.id}-${tanggal}`,
              tanggal,
              jam_masuk: null,
              jam_pulang: null,
              status: "alpha",
            });
          }
        }

        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }

      hasil.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      setData(hasil);
    } catch (err) {
      setMessage(err.message || "Gagal memuat riwayat absensi.");
    } finally {
      setLoading(false);
    }
  }


    if (loading) return <Loading />;

    return (
      <>
        <PageTitle
          title="Riwayat Absensi"
          description="Riwayat kehadiran, keterlambatan, izin, dan sakit kamu."
        />

        <ErrorMessage>{message}</ErrorMessage>

        <div className="content-card table-wrapper">
          <table>
            <thead>
              <tr>
                <th>No.</th>
                <th>Tanggal</th>
                <th>Jam Masuk</th>
                <th>Jam Pulang</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {data.map((item, index) => (
                <tr key={item.id}>
                  <td>{index + 1}</td>
                  <td>{formatDate(item.tanggal)}</td>
                  <td>{formatTime(item.jam_masuk)}</td>
                  <td>{formatTime(item.jam_pulang)}</td>
                  <td>{item.status || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {data.length === 0 && (
            <Empty>Belum ada riwayat absensi.</Empty>
          )}
        </div>
      </>
    );
  }



  /* =========================
    DASHBOARD HOME PESERTA
  ========================= */
  function ParticipantHome({ profile }) {
    const [absensi, setAbsensi] = useState([]);
    const [totalIzin, setTotalIzin] = useState(0);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
      load();
    }, [profile.id]);

    async function load() {
      setLoading(true);

      const { data: p, error } = await getPeserta(profile.id);

      if (error) {
        console.error("Gagal mengambil peserta:", error);
        setLoading(false);
        return;
      }

      const { data: rows, error: absensiError } = await supabase
        .from("absensi")
        .select("*")
        .eq("peserta_id", p.id)
        .order("tanggal", { ascending: false });

      if (absensiError) console.error(absensiError);
      setAbsensi(rows || []);

      const { data: izinRows, error: izinError } = await supabase
        .from("pengajuan_izin")
        .select("tanggal_mulai, tanggal_selesai")
        .eq("peserta_id", p.id)
        .eq("status", "disetujui");

      if (izinError) console.error(izinError);

      const tanggalIzin = new Set();

      (izinRows || []).forEach((izin) => {
        let tanggal = new Date(izin.tanggal_mulai + "T00:00:00Z");
        const tanggalAkhir = new Date(izin.tanggal_selesai + "T00:00:00Z");

        while (tanggal <= tanggalAkhir) {
          tanggalIzin.add(tanggal.toISOString().slice(0, 10));
          tanggal.setUTCDate(tanggal.getUTCDate() + 1);
        }
      });

      setTotalIzin(tanggalIzin.size);
      setLoading(false);
    }

    if (loading) return <Loading />;

    return (
      <>
        <div className="content-card welcome-card">
    <h3>
      Selamat datang di ABSENSI PKL/MAGANG BPS
    </h3>
    <p>
      Halo, {profile.nama_lengkap || "Peserta"}! 
      Selamat beraktivitas dan jangan lupa melakukan absensi hari ini.
    </p>
  </div>

        <div className="stats-grid">
          <StatCard
            title="Total Kehadiran"
            value={absensi.filter((a) => a.jam_masuk).length}
          />

          <StatCard
            title="Hari Ini"
            value={absensi.filter((a) => a.tanggal === today()).length}
          />

          <StatCard
            title="Total Izin/Sakit"
            value={totalIzin}
          />
        </div>
      </>
    );
  }


  /* =========================
    LOGBOOK PESERTA
  ========================= */

  function LogbookPeserta({ profile }) {
    const [peserta, setPeserta] = useState(null);
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState("");
    const [selectedItem, setSelectedItem] = useState(null);

    const initial = {
      tanggal: today(),
      kegiatan: "",
      hasil_pekerjaan: "",
      kendala: "",
    };

    const [form, setForm] = useState(initial);

    useEffect(() => {
      load();
    }, [profile.id]);

    async function load() {
      setLoading(true);

      const { data: p, error } = await getPeserta(profile.id);

      if (error) {
        setMessage(error.message);
        setLoading(false);
        return;
      }

      setPeserta(p);

      const { data: rows, error: logError } = await supabase
        .from("logbook")
        .select("*")
        .eq("peserta_id", p.id)
        .order("tanggal", { ascending: false });

      if (logError) setMessage(logError.message);
      else setData(rows || []);

      setLoading(false);
    }

    async function save(e) {
      e.preventDefault();
      setMessage("");

      const { error } = await supabase.from("logbook").insert({
        peserta_id: peserta.id,
        tanggal: form.tanggal,
        kegiatan: form.kegiatan,
        hasil_pekerjaan: form.hasil_pekerjaan || null,
        kendala: form.kendala || null,
      });

      if (error) {
        setMessage(error.message);
      } else {
        setMessage("Logbook berhasil disimpan.");
        setForm(initial);
        load();
      }
    }

    async function updateLogbook(id, formData) {
      const { error } = await supabase
        .from("logbook")
        .update({
          tanggal: formData.tanggal,
          kegiatan: formData.kegiatan,
          hasil_pekerjaan: formData.hasil_pekerjaan || null,
          kendala: formData.kendala || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("peserta_id", peserta.id);

      if (error) throw error;

      setMessage("Logbook berhasil diperbarui.");
      await load();
    }

    async function deleteLogbook(id) {
      const yakin = window.confirm(
        "Apakah kamu yakin ingin menghapus logbook ini?"
      );

      if (!yakin) return;

      const { error } = await supabase
        .from("logbook")
        .delete()
        .eq("id", id)
        .eq("peserta_id", peserta.id);

      if (error) {
        setMessage(error.message);
      } else {
        setMessage("Logbook berhasil dihapus.");
        load();
      }
    }

    if (loading) return <Loading />;

    return (
      <>
        <PageTitle
          title="Logbook Harian"
          description="Catat kegiatan PKL/Magang kamu."
        />

        <ErrorMessage>{message}</ErrorMessage>

        <form className="content-card form-grid" onSubmit={save}>
          <h3>Tambah Kegiatan</h3>

          <label>Tanggal</label>
          <input
            type="date"
            required
            value={form.tanggal}
            onChange={(e) =>
              setForm({ ...form, tanggal: e.target.value })
            }
          />

          <label>Kegiatan</label>
          <textarea
            required
            rows="4"
            value={form.kegiatan}
            onChange={(e) =>
              setForm({ ...form, kegiatan: e.target.value })
            }
            placeholder="Tuliskan kegiatan yang dilakukan..."
          />

          <label>Hasil Pekerjaan</label>
          <textarea
            rows="3"
            value={form.hasil_pekerjaan}
            onChange={(e) =>
              setForm({ ...form, hasil_pekerjaan: e.target.value })
            }
            placeholder="Tuliskan hasil pekerjaan..."
          />

          <label>Kendala</label>
          <textarea
            rows="3"
            value={form.kendala}
            onChange={(e) =>
              setForm({ ...form, kendala: e.target.value })
            }
            placeholder="Tuliskan kendala jika ada..."
          />

          <button type="submit">Simpan Logbook</button>
        </form>

        <div className="content-card">
          <h3>Riwayat Logbook</h3>

          {data.length ? (
            data.map((item) => (
              <div className="logbook-item" key={item.id}>
                <strong>{formatDate(item.tanggal)}</strong>
                <p><b>Kegiatan:</b> {item.kegiatan}</p>
                <p><b>Hasil:</b> {item.hasil_pekerjaan || "-"}</p>
                <p><b>Kendala:</b> {item.kendala || "-"}</p>

                <div className="action-buttons logbook-actions">
                  <button
                    type="button"
                    onClick={() => setSelectedItem(item)}
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    className="delete-button"
                    onClick={() => deleteLogbook(item.id)}
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))
          ) : (
            <Empty>Belum ada logbook.</Empty>
          )}
        </div>

        {selectedItem && (
          <LogbookModal
            item={selectedItem}
            onClose={() => setSelectedItem(null)}
            onSave={updateLogbook}
          />
        )}
      </>
    );
  }


  /* =========================
    PENGAJUAN IZIN PESERTA
  ========================= */

  function PengajuanIzinPeserta({ profile }) {
    const [peserta, setPeserta] = useState(null);
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState("");
    const [saving, setSaving] = useState(false);

    const initial = {
      jenis_izin: "izin",
      tanggal_mulai: today(),
      tanggal_selesai: today(),
      alasan: "",
      bukti_url: "",
    };

    const [form, setForm] = useState(initial);

    useEffect(() => {
      load();
    }, [profile.id]);

    async function load() {
      setLoading(true);

      const { data: p, error } = await getPeserta(profile.id);

      if (error) {
        setMessage(error.message);
        setLoading(false);
        return;
      }

      setPeserta(p);

      const { data: rows, error: izinError } = await supabase
        .from("pengajuan_izin")
        .select("*")
        .eq("peserta_id", p.id)
        .order("created_at", { ascending: false });

      if (izinError) setMessage(izinError.message);
      else setData(rows || []);

      setLoading(false);
    }

    async function save(e) {
      e.preventDefault();
      setMessage("");

      if (saving) return;

      if (form.tanggal_selesai < form.tanggal_mulai) {
        setMessage("Tanggal selesai tidak boleh sebelum tanggal mulai.");
        return;
      }

      setSaving(true);

      const { error } = await supabase.from("pengajuan_izin").insert({
        peserta_id: peserta.id,
        jenis_izin: form.jenis_izin,
        tanggal_mulai: form.tanggal_mulai,
        tanggal_selesai: form.tanggal_selesai,
        alasan: form.alasan,
        bukti_url: form.bukti_url || null,
        status: "menunggu",
      });

      if (error) {
        setMessage(error.message);
      } else {
        setMessage("Pengajuan berhasil dikirim.");
        setForm(initial);
        await load();
      }

      setSaving(false);
    }

    if (loading) return <Loading />;

    return (
      <>
        <PageTitle
          title="Pengajuan Izin"
          description="Ajukan izin atau sakit kepada admin."
        />

        <ErrorMessage>{message}</ErrorMessage>

        <form className="content-card form-pengajuan" onSubmit={save}>
          <div className="pengajuan-grid">
            <div className="pengajuan-field">
              <label>Jenis Izin</label>
              <select
                value={form.jenis_izin}
                onChange={(e) =>
                  setForm({ ...form, jenis_izin: e.target.value })
                }
              >
                <option value="izin">Izin</option>
                <option value="sakit">Sakit</option>
              </select>
            </div>

            <div className="pengajuan-field">
              <label>Alasan</label>
              <textarea
                required
                rows="2"
                placeholder="Tuliskan alasan izin..."
                value={form.alasan}
                onChange={(e) =>
                  setForm({ ...form, alasan: e.target.value })
                }
              />
            </div>

            <div className="pengajuan-field">
              <label>Tanggal Mulai</label>
              <input
                type="date"
                required
                value={form.tanggal_mulai}
                onChange={(e) =>
                  setForm({ ...form, tanggal_mulai: e.target.value })
                }
              />
            </div>

            <div className="pengajuan-field">
              <label>Tanggal Selesai</label>
              <input
                type="date"
                required
                value={form.tanggal_selesai}
                onChange={(e) =>
                  setForm({ ...form, tanggal_selesai: e.target.value })
                }
              />
            </div>
          </div>

          <button type="submit" disabled={saving}>
            {saving ? "Mengirim..." : "Kirim Pengajuan"}
          </button>
        </form>

        <div className="content-card table-wrapper">
          <h3>Riwayat Pengajuan</h3>

          <table>
            <thead>
              <tr>
                <th>Jenis</th>
                <th>Periode</th>
                <th>Alasan</th>
                <th>Status</th>
                <th>Catatan Admin</th>
              </tr>
            </thead>

            <tbody>
              {data.map((item) => (
                <tr key={item.id}>
                  <td>{item.jenis_izin}</td>
                  <td>
                    {formatDate(item.tanggal_mulai)} -{" "}
                    {formatDate(item.tanggal_selesai)}
                  </td>
                  <td>{item.alasan}</td>
                  <td>{item.status}</td>
                  <td>{item.catatan_admin || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {!data.length && <Empty />}
        </div>
      </>
    );
  }

  /* =========================
    PROFIL PESERTA
  ========================= */

  function ParticipantProfile({ profile }) {
    const [peserta, setPeserta] = useState(null);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState("");

    useEffect(() => {
      load();
    }, [profile.id]);

    async function load() {
      setLoading(true);

      const { data, error } = await getPeserta(profile.id);

      if (error) {
        setMessage(error.message);
      } else {
        setPeserta(data);
      }

      setLoading(false);
    }

    if (loading) return <Loading />;

    if (!peserta) {
      return <ErrorMessage>{message || "Data peserta tidak ditemukan."}</ErrorMessage>;
    }

    return (
      <>
        <PageTitle
          title="Profil Peserta"
          description="Informasi data diri peserta PKL/Magang."
        />

        <div className="content-card">
          <h3>Informasi Peserta</h3>

          <div className="profile-info">
            <p><strong>Nama:</strong> {profile.nama_lengkap}</p>
            <p><strong>Email:</strong> {profile.email}</p>
            <p><strong>NIS/NIM:</strong> {peserta.nomor_identitas}</p>
            <p><strong>Jenis Peserta:</strong> {peserta.jenis_peserta}</p>
            <p><strong>Instansi:</strong> {peserta.asal_instansi}</p>
            <p><strong>Jurusan:</strong> {peserta.jurusan || "-"}</p>
            <p><strong>Tanggal Mulai:</strong> {formatDate(peserta.tanggal_mulai)}</p>
            <p><strong>Tanggal Selesai:</strong> {formatDate(peserta.tanggal_selesai)}</p>
            <p><strong>Status:</strong> {peserta.status}</p>
          </div>
        </div>
      </>
    );
  }



  /* =========================
    NONAKTIFKAN AKUN
  ========================= */

  function NonaktifkanAkun({ profile, onLogout }) {
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [confirm, setConfirm] = useState(false);

    async function deactivate() {
      setLoading(true);
      setMessage("");

      try {
        await callFunction({
          action: "deactivate_account",
        });

        setMessage("Akun berhasil dinonaktifkan.");
        await onLogout();
      } catch (err) {
        setMessage(err.message);
      } finally {
        setLoading(false);
      }
    }

    return (
      <div className="content-card">
        <PageTitle
          title="Nonaktifkan Akun"
          description="Gunakan fitur ini setelah masa PKL/Magang kamu selesai."
        />

        <p>
          Jika akun dinonaktifkan, kamu tidak dapat menggunakan akun ini
          untuk melakukan absensi atau mengakses menu peserta.
        </p>

        <ErrorMessage>{message}</ErrorMessage>

        {!confirm ? (
          <button onClick={() => setConfirm(true)}>
            Nonaktifkan Akun Saya
          </button>
        ) : (
          <>
            <p>Apakah kamu yakin ingin menonaktifkan akun ini?</p>

            <button onClick={deactivate} disabled={loading}>
              {loading ? "Memproses..." : "Ya, Nonaktifkan"}
            </button>

            <button onClick={() => setConfirm(false)}>
              Batal
            </button>
          </>
        )}
      </div>
    );
  }

  /* =========================
    PETUGAS KANTOR
  ========================= */

  function OfficeDashboard({ profile, onLogout }) {
    const [nomor, setNomor] = useState("");
    const [peserta, setPeserta] = useState(null);
    const [absensi, setAbsensi] = useState(null);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");

    async function verify(e) {
      e.preventDefault();
      setLoading(true);
      setMessage("");
      setPeserta(null);
      setAbsensi(null);

      try {
        const { data, error } = await supabase
          .from("peserta")
          .select("id,nomor_identitas,status,profiles(nama_lengkap)")
          .eq("nomor_identitas", nomor.trim())
          .eq("status", "aktif")
          .single();

        if (error || !data) {
          throw new Error(
            "Peserta tidak ditemukan atau sudah tidak aktif."
          );
        }

        if (!data.profiles?.nama_lengkap) {
          throw new Error("Data profil peserta tidak ditemukan.");
        }

        setPeserta(data);

        const { data: attendance, error: attendanceError } =
          await supabase
            .from("absensi")
            .select("*")
            .eq("peserta_id", data.id)
            .eq("tanggal", today())
            .maybeSingle();

        if (attendanceError) throw attendanceError;

        setAbsensi(attendance);
      } catch (err) {
        setMessage(err.message);
      } finally {
        setLoading(false);
      }
    }

    async function attend(type) {
      if (!peserta) return;

      setLoading(true);
      setMessage("");

      try {
        const result = await callFunction({
          action: "office_attendance",
          nama_lengkap: peserta.profiles.nama_lengkap,
          nomor_identitas: peserta.nomor_identitas,
          jenis_absensi: type === "masuk" ? "masuk" : "pulang",
        });

        setMessage(result.message || "Absensi berhasil disimpan.");

        const { data: attendance, error } = await supabase
          .from("absensi")
          .select("*")
          .eq("peserta_id", peserta.id)
          .eq("tanggal", today())
          .maybeSingle();

        if (error) throw error;

        setAbsensi(attendance);
      } catch (err) {
        setMessage(err.message);
      } finally {
        setLoading(false);
      }
    }

    return (
      <div className="office-page">
        <header className="office-header">
          <div>
            <h1>ABSENSI PKL/MAGANG BPS</h1>
            <p>Untuk Absensi Di Kantor</p>
          </div>

          <button onClick={onLogout}>Keluar</button>
        </header>

        <div className="office-card">
          <h2>Absensi Peserta</h2>

          <p>
            Masukkan NIS/NIM untuk melakukan verifikasi
            dan mencatat kehadiran peserta.
          </p>

          <ErrorMessage>{message}</ErrorMessage>

          <form onSubmit={verify}>
            <label>NIS/NIM</label>

            <input
              type="password"
              placeholder="Masukkan NIS/NIM"
              value={nomor}
              onChange={(e) => setNomor(e.target.value)}
              required
            />

            <button type="submit" disabled={loading}>
              {loading ? "Memverifikasi..." : "Verifikasi Peserta"}
            </button>
          </form>     
        </div>

        
  {peserta && (
    <div className="office-card">
      <div className="office-verified">
        <h2>{peserta.profiles.nama_lengkap}</h2>
      </div>

      <h2>Absensi Hari Ini</h2>

      <div className="office-attendance-info">
        <p>
          <strong>Jam Masuk:</strong>{" "}
          {formatTime(absensi?.jam_masuk)}
        </p>

        <p>
          <strong>Jam Pulang:</strong>{" "}
          {formatTime(absensi?.jam_pulang)}
        </p>
      </div>

      <div className="office-actions">
        <button
          onClick={() => attend("masuk")}
          disabled={loading || Boolean(absensi?.jam_masuk)}
        >
          {loading ? "Memproses..." : "Absen Masuk"}
        </button>

        <button
          onClick={() => attend("pulang")}
          disabled={
            loading ||
            !absensi?.jam_masuk ||
            Boolean(absensi?.jam_pulang)
          }
        >
          {loading ? "Memproses..." : "Absen Pulang"}
        </button>
      </div>

      {absensi?.jam_masuk && (
        <p className="success-message">
          Absensi masuk sudah tercatat.
        </p>
      )}

      {absensi?.jam_pulang && (
        <p className="success-message">
          Absensi pulang sudah tercatat.
        </p>
      )}
    </div>
  )}

      </div>
    );
  }

  export default App;
