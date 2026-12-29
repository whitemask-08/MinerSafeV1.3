import React, { useState } from 'react';
import './Login.css';
import api from '../api';
import Icon from './Icon';

const getStrength = (pw) => {
  if (!pw) return { score: 0, label: '', cls: '' };
  let score = 0;
  if (pw.length >= 8)          score++;
  if (/[A-Z]/.test(pw))        score++;
  if (/[0-9]/.test(pw))        score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score, label: 'Lemah',  cls: 'weak' };
  if (score <= 2) return { score, label: 'Sedang', cls: 'medium' };
  return           { score, label: 'Kuat',  cls: 'strong' };
};

const SignInPanel = ({ onLogin }) => {
  const [username, setUsername]         = useState('');
  const [password, setPassword]         = useState('');
  const [error, setError]               = useState('');
  const [isLoading, setIsLoading]       = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe]     = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }
    setIsLoading(true);
    setError('');

    try {
      const response = await api.post('/api/login', { username: username.trim(), password });
      if (response.data.success) {
        const user = response.data.user || {};
        const token = response.data.token || '';
        const mappedUser = {
          id: user.id,
          username: user.username,
          role: user.role,
          firstName: user.firstName || user.first_name || '',
          lastName: user.lastName || user.last_name || '',
          email: user.email || '',
          positionTitle: user.positionTitle || user.position_title || 'Operator Lapangan',
          createdAt: user.createdAt || user.created_at || null,
          token,
        };
        onLogin(mappedUser);
      } else {
        setError(response.data.message || 'Username atau password salah.');
      }
    } catch (err) {
      if (err.response) {
        setError(err.response.data.message || 'Username atau password salah.');
      } else {
        setError('Tidak dapat terhubung ke server backend.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-panel active" id="panel-signin">
      {error && (
        <div className="error-message" role="alert">
          <Icon name="alert-triangle" size={15} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="si-username">Username</label>
          <div className="input-wrapper">
            <span className="input-icon"><Icon name="user" size={15} /></span>
            <input
              id="si-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username"
              required
              disabled={isLoading}
              autoComplete="username"
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="si-password">Password</label>
          <div className="input-wrapper">
            <span className="input-icon"><Icon name="lock" size={15} /></span>
            <input
              id="si-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
              required
              disabled={isLoading}
              autoComplete="current-password"
              className="input-has-toggle"
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword(!showPassword)}
              disabled={isLoading}
              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
            >
              {showPassword ? <Icon name="eye-off" size={15} /> : <Icon name="eye" size={15} />}
            </button>
          </div>
        </div>

        <div className="form-options">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              disabled={isLoading}
            />
            <span>Ingat sesi ini</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className={`btn-primary${isLoading ? ' loading' : ''}`}
        >
          {isLoading ? (
            <><span className="spinner" /> Memeriksa akun...</>
          ) : 'Masuk'}
        </button>
      </form>
    </div>
  );
};

const SignUpPanel = ({ onSwitchToLogin }) => {
  const [form, setForm] = useState({
    firstName:       '',
    lastName:        '',
    email:           '',
    positionTitle:   '',
    username:        '',
    password:        '',
    confirmPassword: '',
    agreeTerms:      false,
  });
  const [errors, setErrors]             = useState({});
  const [isLoading, setIsLoading]       = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm]   = useState(false);
  const [successMsg, setSuccessMsg]     = useState('');

  const strength = getStrength(form.password);

  const set = (key) => (e) =>
    setForm((prev) => ({
      ...prev,
      [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
    }));

  const validate = () => {
    const errs = {};
    if (!form.firstName.trim()) errs.firstName = 'Nama depan wajib diisi';
    if (!form.lastName.trim())  errs.lastName  = 'Nama belakang wajib diisi';
    if (!form.email.trim())     errs.email     = 'Email wajib diisi';
    else if (!/\S+@\S+\.\S+/.test(form.email)) errs.email = 'Format email tidak valid';
    if (!form.positionTitle.trim()) errs.positionTitle = 'Posisi wajib diisi';
    if (!form.username.trim())  errs.username  = 'Username wajib diisi';
    else if (form.username.length < 4) errs.username = 'Minimal 4 karakter';
    if (!form.password)         errs.password  = 'Password wajib diisi';
    else if (form.password.length < 8) errs.password = 'Minimal 8 karakter';
    if (form.password !== form.confirmPassword) errs.confirmPassword = 'Password tidak cocok';
    if (!form.agreeTerms)       errs.agreeTerms = 'Centang persetujuan terlebih dahulu';
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    setIsLoading(true);
    setErrors({});

    try {
      const response = await api.post('/api/register', {
        first_name:     form.firstName.trim(),
        last_name:      form.lastName.trim(),
        email:          form.email.trim(),
        position_title: form.positionTitle.trim(),
        username:       form.username.trim(),
        password:       form.password,
      });

      if (response.data.success) {
        setSuccessMsg('Akun berhasil dibuat. Mengalihkan ke halaman masuk...');
        setTimeout(() => onSwitchToLogin(), 1600);
      } else {
        setErrors({ server: response.data.message || 'Pendaftaran gagal.' });
      }
    } catch (err) {
      if (err.response) {
        setErrors({ server: err.response.data.message || 'Pendaftaran gagal.' });
      } else {
        setErrors({ server: 'Tidak dapat terhubung ke server backend.' });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const FieldError = ({ field }) =>
    errors[field] ? (
      <div className="field-error">
        <Icon name="alert-circle" size={11} /> {errors[field]}
      </div>
    ) : null;

  return (
    <div className="auth-panel active" id="panel-signup">
      {errors.server && (
        <div className="error-message" role="alert">
          <Icon name="alert-triangle" size={15} />
          <span>{errors.server}</span>
        </div>
      )}
      {successMsg && (
        <div className="success-message" role="status">
          <Icon name="check-circle" size={15} />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="su-fname">Nama Depan</label>
            <div className="input-wrapper">
              <span className="input-icon"><Icon name="user" size={15} /></span>
              <input
                id="su-fname"
                type="text"
                value={form.firstName}
                onChange={set('firstName')}
                placeholder="Ahmad"
                disabled={isLoading}
                autoComplete="given-name"
              />
            </div>
            <FieldError field="firstName" />
          </div>

          <div className="form-group">
            <label htmlFor="su-lname">Nama Belakang</label>
            <div className="input-wrapper">
              <span className="input-icon"><Icon name="user" size={15} /></span>
              <input
                id="su-lname"
                type="text"
                value={form.lastName}
                onChange={set('lastName')}
                placeholder="Fauzi"
                disabled={isLoading}
                autoComplete="family-name"
              />
            </div>
            <FieldError field="lastName" />
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="su-email">Email</label>
            <div className="input-wrapper">
              <span className="input-icon"><Icon name="mail" size={15} /></span>
              <input
                id="su-email"
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="nama@perusahaan.com"
                disabled={isLoading}
                autoComplete="email"
              />
            </div>
            <FieldError field="email" />
          </div>

          <div className="form-group">
            <label htmlFor="su-position">Posisi</label>
            <div className="input-wrapper">
              <span className="input-icon"><Icon name="briefcase" size={15} /></span>
              <input
                id="su-position"
                type="text"
                value={form.positionTitle}
                onChange={set('positionTitle')}
                placeholder="Operator Lapangan"
                disabled={isLoading}
                autoComplete="organization-title"
              />
            </div>
            <FieldError field="positionTitle" />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="su-username">Username</label>
          <div className="input-wrapper">
            <span className="input-icon"><Icon name="at-sign" size={15} /></span>
            <input
              id="su-username"
              type="text"
              value={form.username}
              onChange={set('username')}
              placeholder="username_operator"
              disabled={isLoading}
              autoComplete="username"
            />
          </div>
          <FieldError field="username" />
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="su-password">Password</label>
            <div className="input-wrapper">
              <span className="input-icon"><Icon name="lock" size={15} /></span>
              <input
                id="su-password"
                type={showPassword ? 'text' : 'password'}
                value={form.password}
                onChange={set('password')}
                placeholder="Min. 8 karakter"
                disabled={isLoading}
                autoComplete="new-password"
                className="input-has-toggle"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                disabled={isLoading}
                aria-label={showPassword ? 'Sembunyikan' : 'Tampilkan'}
              >
                {showPassword ? <Icon name="eye-off" size={15} /> : <Icon name="eye" size={15} />}
              </button>
            </div>
            {form.password && (
              <div className="strength-row">
                <div className="strength-bar">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className={`strength-seg${strength.score >= n ? ` ${strength.cls}` : ''}`} />
                  ))}
                </div>
                <span className={`strength-label ${strength.cls}`}>{strength.label}</span>
              </div>
            )}
            <FieldError field="password" />
          </div>

          <div className="form-group">
            <label htmlFor="su-confirm">Ulangi Password</label>
            <div className="input-wrapper">
              <span className="input-icon"><Icon name="shield-check" size={15} /></span>
              <input
                id="su-confirm"
                type={showConfirm ? 'text' : 'password'}
                value={form.confirmPassword}
                onChange={set('confirmPassword')}
                placeholder="Konfirmasi password"
                disabled={isLoading}
                autoComplete="new-password"
                className="input-has-toggle"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowConfirm(!showConfirm)}
                disabled={isLoading}
                aria-label={showConfirm ? 'Sembunyikan' : 'Tampilkan'}
              >
                {showConfirm ? <Icon name="eye-off" size={15} /> : <Icon name="eye" size={15} />}
              </button>
            </div>
            <FieldError field="confirmPassword" />
          </div>
        </div>

        <label className="terms-label">
          <input
            type="checkbox"
            checked={form.agreeTerms}
            onChange={set('agreeTerms')}
            disabled={isLoading}
          />
          <span>Saya menyetujui ketentuan penggunaan sistem MinerSafe.</span>
        </label>
        <FieldError field="agreeTerms" />

        <button
          type="submit"
          disabled={isLoading}
          className={`btn-primary${isLoading ? ' loading' : ''}`}
        >
          {isLoading ? (
            <><span className="spinner" /> Mendaftarkan...</>
          ) : 'Buat Akun'}
        </button>
      </form>
    </div>
  );
};

const Login = ({ onLogin }) => {
  const [activeTab, setActiveTab] = useState('signin');

  return (
    <div className="login-container">
      <div className="login-split-shell">
        <section className="login-brand-pane" aria-label="Tentang MinerSafe">
          <div className="login-brand-top">
            <div className="login-logo-showcase">
              <img src="/brand/logo-vertical.png" alt="MinerSafe — Smart Safety for Miners" />
            </div>

            <div className="login-system-copy">
              <h1>Monitoring Keselamatan Tambang</h1>
              <p>
                Pemantauan gas berbahaya, posisi pekerja, dan sinyal darurat SOS dari helm IoT secara langsung.
              </p>
            </div>

            <ul className="login-feature-list">
              <li>
                <span className="lf-dot" />
                <span>Telemetri 5 sensor gas (MQ-2, MQ-4, MQ-7, MQ-135, MQ-136)</span>
              </li>
              <li>
                <span className="lf-dot" />
                <span>Pelacakan titik checkpoint LoRa pada peta tambang</span>
              </li>
              <li>
                <span className="lf-dot" />
                <span>Peringatan dini ambang batas dan alarm SOS real-time</span>
              </li>
            </ul>
          </div>

          <div className="login-brand-credit">
            <span className="credit-ver">MinerSafe v1.3</span>
            <span className="credit-dev">Adly Absyari · AernestLab Dev</span>
            <div className="credit-links">
              <a href="https://instagram.com/adlyabsyari_" target="_blank" rel="noreferrer">@adlyabsyari_</a>
              <span>·</span>
              <a href="https://profile.aernest.id/adlyabsyari" target="_blank" rel="noreferrer">profile.aernest.id/adlyabsyari</a>
            </div>
          </div>
        </section>

        <section className="login-form-pane">
          <div className="login-form-head">
            <h2>{activeTab === 'signin' ? 'Masuk ke Dashboard' : 'Daftar Akun Baru'}</h2>
            <p>
              {activeTab === 'signin'
                ? 'Gunakan akun operator atau administrator untuk melanjutkan.'
                : 'Akun baru akan masuk sebagai Viewer sampai diubah oleh Admin.'}
            </p>
          </div>

          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'signin'}
              aria-controls="panel-signin"
              className={`auth-tab${activeTab === 'signin' ? ' active' : ''}`}
              onClick={() => setActiveTab('signin')}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'signup'}
              aria-controls="panel-signup"
              className={`auth-tab${activeTab === 'signup' ? ' active' : ''}`}
              onClick={() => setActiveTab('signup')}
            >
              Daftar
            </button>
          </div>

          {activeTab === 'signin' ? (
            <SignInPanel onLogin={onLogin} />
          ) : (
            <SignUpPanel onSwitchToLogin={() => setActiveTab('signin')} />
          )}

          <div className="switch-link-row">
            {activeTab === 'signin' ? (
              <p>
                Belum punya akun?{' '}
                <button type="button" className="switch-link" onClick={() => setActiveTab('signup')}>
                  Daftar di sini
                </button>
              </p>
            ) : (
              <p>
                Sudah punya akun?{' '}
                <button type="button" className="switch-link" onClick={() => setActiveTab('signin')}>
                  Masuk sekarang
                </button>
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default Login;
