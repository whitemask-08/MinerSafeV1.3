import React, { useState, useEffect } from 'react';
import api from '../api';
import Icon from './Icon';
import { useConfirm, useToast } from './ConfirmProvider';

const POSITION_OPTIONS = [
  'System Administrator',
  'Kepala Shift Tambang',
  'Supervisor Tambang',
  'Safety Officer',
  'Ventilation Officer',
  'Geologist',
  'Surveyor Tambang',
  'Operator Lapangan',
  'Teknisi Maintenance',
  'Control Room Operator',
];

const AdminPanel = ({ onClose }) => {
  const confirm = useConfirm();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.get('/api/web-accounts');
      if (res.data.success) {
        setUsers(res.data.data);
      } else {
        setError(res.data.message || 'Gagal memuat daftar akun.');
      }
    } catch (err) {
      setError('Gagal mengambil data akun dari server.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    try {
      const res = await api.put(`/api/web-accounts/${userId}/role`, { role: newRole });
      if (res.data.success) {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u)));
        toast.success(`Hak akses diperbarui menjadi ${newRole.toUpperCase()}.`);
      } else {
        toast.error(res.data.message || 'Gagal memperbarui hak akses.');
      }
    } catch (err) {
      toast.error('Gagal memperbarui hak akses.');
      console.error(err);
    }
  };

  const handlePositionChange = async (userId, positionTitle) => {
    try {
      const res = await api.put(`/api/web-accounts/${userId}/profile`, { position_title: positionTitle });
      if (res.data.success) {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, position_title: positionTitle } : u)));
        toast.success('Posisi operator diperbarui.');
      } else {
        toast.error(res.data.message || 'Gagal memperbarui posisi.');
      }
    } catch (err) {
      toast.error('Gagal memperbarui posisi.');
      console.error(err);
    }
  };

  const handleDeleteAccount = async (userId, username) => {
    if (username === 'admin') {
      toast.warning('Akun administrator utama tidak dapat dihapus.');
      return;
    }

    const ok = await confirm({
      title: 'Hapus Akun Operator',
      message: `Yakin ingin menghapus akun "${username}"?`,
      detail: 'Akun yang sudah dihapus tidak dapat dikembalikan.',
      confirmText: 'Hapus Akun',
      cancelText: 'Batal',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      const res = await api.delete(`/api/web-accounts/${userId}`);
      if (res.data.success) {
        setUsers((prev) => prev.filter((u) => u.id !== userId));
        toast.success(`Akun "${username}" berhasil dihapus.`);
      } else {
        toast.error(res.data.message || 'Gagal menghapus akun.');
      }
    } catch (err) {
      toast.error('Gagal menghapus akun.');
      console.error(err);
    }
  };

  const roleCounts = users.reduce(
    (acc, user) => {
      const role = user.role || 'viewer';
      acc[role] = (acc[role] || 0) + 1;
      return acc;
    },
    { admin: 0, editor: 0, viewer: 0, blocked: 0 }
  );

  const formatName = (user) => {
    const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
    return fullName || '-';
  };

  const getPositionLabel = (user) => {
    if (typeof user.position_title === 'string' && user.position_title.trim()) {
      return user.position_title.trim();
    }
    return user.username === 'admin' ? 'System Administrator' : 'Operator Lapangan';
  };

  return (
    <div className="admin-panel-overlay" onClick={onClose}>
      <div className="admin-panel-shell" onClick={(e) => e.stopPropagation()}>
        <div className="admin-panel-header">
          <div className="admin-panel-heading">
            <h2>
              <Icon name="shield" size={18} />
              <span>Admin Panel</span>
            </h2>
            <p>Kelola hak akses dan jabatan operator yang terdaftar di MinerSafe.</p>
          </div>
          <button
            type="button"
            className="admin-panel-close"
            onClick={onClose}
            aria-label="Tutup Admin Panel"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="admin-panel-summary">
          <div className="admin-summary-card">
            <span className="admin-summary-label">Total Akun</span>
            <strong>{users.length}</strong>
          </div>
          <div className="admin-summary-card admin-summary-card-danger">
            <span className="admin-summary-label">Admin</span>
            <strong>{roleCounts.admin}</strong>
          </div>
          <div className="admin-summary-card admin-summary-card-warn">
            <span className="admin-summary-label">Editor / Viewer</span>
            <strong>{roleCounts.editor + roleCounts.viewer}</strong>
          </div>
          <div className="admin-summary-card admin-summary-card-safe">
            <span className="admin-summary-label">Diblokir</span>
            <strong>{roleCounts.blocked}</strong>
          </div>
        </div>

        <div className="admin-panel-body">
          {loading ? (
            <div className="admin-panel-state">Memuat daftar akun...</div>
          ) : error ? (
            <div className="admin-panel-error">
              <Icon name="alert-triangle" size={16} /> {error}
            </div>
          ) : (
            <div className="admin-panel-table-wrap">
              <table className="admin-panel-table">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Nama & Email</th>
                    <th>Posisi</th>
                    <th>Hak Akses</th>
                    <th style={{ width: 64, textAlign: 'right' }}>Hapus</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <div className="admin-user-cell">
                          <span className="admin-user-name">{user.username}</span>
                          {user.username === 'admin' && (
                            <span className="admin-user-badge">Admin Utama</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="admin-user-cell">
                          <span className="admin-user-fullname">{formatName(user)}</span>
                          <span className="admin-user-email">{user.email || '-'}</span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-select-wrap">
                          <select
                            className="admin-panel-select"
                            value={getPositionLabel(user)}
                            onChange={(e) => handlePositionChange(user.id, e.target.value)}
                          >
                            {POSITION_OPTIONS.map((option) => (
                              <option key={option} value={option}>{option}</option>
                            ))}
                          </select>
                          <span className="admin-select-chevron" aria-hidden="true">
                            <Icon name="chevron-down" size={14} />
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-select-wrap">
                          <select
                            className="admin-panel-select"
                            value={user.role}
                            onChange={(e) => handleRoleChange(user.id, e.target.value)}
                            disabled={user.username === 'admin'}
                          >
                            <option value="viewer">Viewer</option>
                            <option value="editor">Editor</option>
                            <option value="admin">Admin</option>
                            <option value="blocked">Diblokir</option>
                          </select>
                          <span className="admin-select-chevron" aria-hidden="true">
                            <Icon name="chevron-down" size={14} />
                          </span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="admin-action-btn-delete"
                          onClick={() => handleDeleteAccount(user.id, user.username)}
                          disabled={user.username === 'admin'}
                          title="Hapus Akun"
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminPanel;
