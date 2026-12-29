import React, { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import 'leaflet/dist/leaflet.css';
import './MapEditor.css';
import api from '../api';
import Icon, { iconMarkup } from './Icon';
import ActionMenu from './ActionMenu';
import { useConfirm, useToast } from './ConfirmProvider';

const MapEditor = () => {
  const confirm = useConfirm();
  const toast = useToast();

  const [mapData, setMapData] = useState([]);
  const [mapImage, setMapImage] = useState(null);
  const [mapBounds, setMapBounds] = useState(null);
  const [activeTab, setActiveTab] = useState('view'); // 'view' | 'add'
  const [editMode, setEditMode] = useState(true);
  const [selectedNode, setSelectedNode] = useState(null);
  const [selectedNodeNameDraft, setSelectedNodeNameDraft] = useState('');
  const [selectedNodeIdDraft, setSelectedNodeIdDraft] = useState('');
  const [uploadedMapId, setUploadedMapId] = useState(null);
  const [tempNode, setTempNode] = useState(null);
  const [users, setUsers] = useState([]);
  const [showUserManager, setShowUserManager] = useState(false);
  const [savingMap, setSavingMap] = useState(false);

  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const mapBoundsRef = useRef(null);
  const fileInputRef = useRef(null);
  const markersRef = useRef([]);
  const userMarkersRef = useRef([]);
  const overlayRef = useRef(null);

  useEffect(() => {
    mapBoundsRef.current = mapBounds;
  }, [mapBounds]);

  const loadMapData = async () => {
    try {
      const response = await api.get('/api/map-data');
      if (response.data) {
        setMapData(response.data.mapData || []);
        setMapImage(response.data.mapImage);
        setMapBounds(response.data.mapBounds);
        setUploadedMapId(response.data.mapId);
      }
    } catch (error) {
      console.error('Error loading map data:', error);
    }
  };

  const fetchUsers = async () => {
    try {
      const response = await api.get('/api/users');
      setUsers(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Error fetching users:', error);
    }
  };

  useEffect(() => {
    loadMapData();
    fetchUsers();
    const interval = setInterval(fetchUsers, 5000);
    return () => clearInterval(interval);
  }, []);

  const isMapAlive = (map) => Boolean(map && map._loaded && map._mapPane && map.getContainer());

  const safeRemoveMap = (map) => {
    if (!map) return;
    try {
      if (map.scrollWheelZoom) map.scrollWheelZoom.disable();
      if (map.doubleClickZoom) map.doubleClickZoom.disable();
      if (map.boxZoom) map.boxZoom.disable();
      if (map.touchZoom) map.touchZoom.disable();
      map.stop();
      map.off();
      map.remove();
    } catch (e) {}
  };

  const initializeMap = () => {
    if (mapInstanceRef.current || !mapRef.current) return;
    const map = L.map(mapRef.current, {
      crs: L.CRS.EPSG3857,
      minZoom: 8,
      maxZoom: 18,
      zoomControl: true,
      attributionControl: false,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    });
    mapInstanceRef.current = map;
    map.setView([-2.5, 115], 13, { animate: false });
  };

  const updateImageOverlay = () => {
    const map = mapInstanceRef.current;
    if (!isMapAlive(map)) return;
    if (overlayRef.current) {
      try { overlayRef.current.remove(); } catch (e) {}
      overlayRef.current = null;
    }
    const imageUrl = mapImage || '/map.png';
    const bounds = mapBounds || [[-2.7, 114.4], [-2.3, 115.6]];
    try {
      overlayRef.current = L.imageOverlay(imageUrl, bounds).addTo(map);
      if (isMapAlive(map)) {
        map.fitBounds(bounds, { animate: false });
      }
    } catch (e) {}
  };

  const handleMapClick = useCallback((e) => {
    if (!editMode) {
      setSelectedNode(null);
      setTempNode(null);
      return;
    }
    if (activeTab === 'add') {
      setTempNode({
        customId: '',
        latitude: e.latlng.lat,
        longitude: e.latlng.lng,
        name: `Pos ${mapData.length + 1}`,
      });
      setSelectedNode(null);
      return;
    }
    setSelectedNode(null);
    setTempNode(null);
  }, [activeTab, editMode, mapData.length]);

  useEffect(() => {
    if (mapRef.current && !mapInstanceRef.current) {
      initializeMap();
    }

    const resizeObserver = new ResizeObserver(() => {
      const map = mapInstanceRef.current;
      if (isMapAlive(map)) {
        try {
          map.invalidateSize({ animate: false });
          const bounds = mapBoundsRef.current || [[-2.7, 114.4], [-2.3, 115.6]];
          map.fitBounds(bounds, { animate: false, padding: [10, 10] });
        } catch (e) {}
      }
    });

    if (mapRef.current) {
      resizeObserver.observe(mapRef.current);
    }

    return () => {
      resizeObserver.disconnect();
      if (overlayRef.current) {
        try { overlayRef.current.remove(); } catch (e) {}
        overlayRef.current = null;
      }
      safeRemoveMap(mapInstanceRef.current);
      mapInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mapInstanceRef.current) {
      updateImageOverlay();
    }
  }, [mapImage, mapBounds]);

  useEffect(() => {
    if (!mapInstanceRef.current) return;
    mapInstanceRef.current.off('click');
    mapInstanceRef.current.on('click', handleMapClick);
    return () => {
      if (!mapInstanceRef.current) return;
      mapInstanceRef.current.off('click');
    };
  }, [handleMapClick]);

  useEffect(() => {
    updateMarkers();
  }, [mapData, editMode, selectedNode, tempNode, users]);

  useEffect(() => {
    setSelectedNodeNameDraft(selectedNode?.name ? String(selectedNode.name) : '');
    setSelectedNodeIdDraft(selectedNode?.id != null ? String(selectedNode.id) : '');
  }, [selectedNode?.id, selectedNode?.name]);

  const handleMarkerDragEnd = async (e, node) => {
    if (!editMode) return;
    const newLatLng = e.target.getLatLng();
    const updatedNode = { ...node, latitude: newLatLng.lat, longitude: newLatLng.lng };
    setMapData((prev) => prev.map((n) => (n.id === node.id ? updatedNode : n)));
    if (selectedNode && selectedNode.id === node.id) {
      setSelectedNode(updatedNode);
    }
    try {
      await api.put(`/api/edit-node/${encodeURIComponent(node.id)}`, {
        latitude: newLatLng.lat,
        longitude: newLatLng.lng,
        name: node.name,
      });
      toast.success(`Posisi "${node.name}" diperbarui.`);
    } catch (error) {
      console.error('Error updating node position:', error);
      toast.error(error.response?.data?.error || 'Gagal memperbarui posisi stasiun.');
      loadMapData();
    }
  };

  const updateMarkers = () => {
    if (!mapInstanceRef.current || !mapInstanceRef.current.getPane('mapPane')) return;

    markersRef.current.forEach((marker) => mapInstanceRef.current.removeLayer(marker));
    markersRef.current = [];

    const createMarker = (node, isTemp = false) => {
      const isSelected = !isTemp && selectedNode && selectedNode.id === node.id;
      const icon = L.divIcon({
        className: `custom-node-marker ${isSelected ? 'selected' : ''} ${isTemp ? 'temp' : ''}`,
        html: `<div class="station-marker-editor"><div class="icon">${iconMarkup('radio', 13)}</div></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        popupAnchor: [0, -13],
      });

      const marker = L.marker([node.latitude, node.longitude], {
        draggable: Boolean(editMode && !isTemp),
        icon,
      }).addTo(mapInstanceRef.current);

      if (!isTemp) {
        marker.bindTooltip(`${node.name} (#${node.id})`, {
          permanent: false,
          direction: 'top',
          offset: [0, -12],
        });

        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedNode(node);
          setSelectedNodeNameDraft(node.name || '');
          setSelectedNodeIdDraft(String(node.id ?? ''));
          setTempNode(null);
          setActiveTab('view');
        });

        marker.on('dragend', (e) => handleMarkerDragEnd(e, node));
      } else {
        marker.bindTooltip('Titik stasiun baru (klik peta untuk geser)', {
          permanent: true,
          direction: 'top',
          offset: [0, -12],
        });
      }

      markersRef.current.push(marker);
    };

    mapData.forEach((node) => createMarker(node, false));
    if (tempNode) createMarker(tempNode, true);

    userMarkersRef.current.forEach((marker) => mapInstanceRef.current.removeLayer(marker));
    userMarkersRef.current = [];

    const getNodeByLocation = (location) => {
      if (!location) return null;
      let node = mapData.find((n) => String(n.id) === String(location));
      if (!node) {
        node = mapData.find((n) => String(n.name || '').toLowerCase() === String(location).toLowerCase());
      }
      return node;
    };

    const usersByLocation = {};
    users.forEach((user) => {
      const loc = user.location || 'UNKNOWN';
      if (!usersByLocation[loc]) usersByLocation[loc] = [];
      usersByLocation[loc].push(user);
    });

    Object.keys(usersByLocation).forEach((loc) => {
      const node = getNodeByLocation(loc);
      if (!node) return;
      usersByLocation[loc].forEach((user, index) => {
        const offset = 0.00015;
        const lat = node.latitude - index * offset;
        const lng = node.longitude + index * offset;
        const offline = !user.last_data_time || (Date.now() - new Date(user.last_data_time).getTime() > 15000);

        const userIcon = L.divIcon({
          className: 'user-marker-editor',
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;${offline ? 'opacity:0.55;' : ''}">
              <div style="background:#161a13;border:1px solid #3ecf6e;color:#3ecf6e;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;">
                ${iconMarkup('user', 12)}
              </div>
              <div style="background:rgba(11,13,10,0.85);color:#e8e6dc;padding:1px 5px;border-radius:4px;font-size:10px;white-space:nowrap;margin-top:2px;">
                ${user.name}
              </div>
            </div>
          `,
          iconSize: [44, 42],
          iconAnchor: [22, 21],
        });

        const marker = L.marker([lat, lng], {
          icon: userIcon,
          interactive: false,
          zIndexOffset: 1000,
        }).addTo(mapInstanceRef.current);

        userMarkersRef.current.push(marker);
      });
    });
  };

  const handleAddNodeSubmit = async () => {
    if (!editMode || !tempNode) return;
    if (!String(tempNode.name || '').trim()) {
      toast.warning('Nama stasiun wajib diisi.');
      return;
    }

    try {
      const customIdVal = tempNode.customId ? String(tempNode.customId).trim() : null;
      const response = await api.post('/api/add-node', {
        id: customIdVal,
        latitude: tempNode.latitude,
        longitude: tempNode.longitude,
        name: tempNode.name.trim(),
        mapId: uploadedMapId ?? null,
      });
      if (response.data.success) {
        const nodeId = response.data.nodeId;
        const newNode = { ...tempNode, id: nodeId, name: tempNode.name.trim() };
        setMapData((prev) => [...prev, newNode]);
        setTempNode(null);
        setActiveTab('view');
        setSelectedNode(newNode);
        toast.success(`Stasiun "${newNode.name}" berhasil ditambahkan.`);
      }
    } catch (error) {
      console.error('Error adding node:', error);
      toast.error(error.response?.data?.error || 'Gagal menambahkan stasiun.');
    }
  };

  const handleEditNodeSubmit = async () => {
    if (!editMode || !selectedNode) return;
    const newName = String(selectedNodeNameDraft || '').trim();
    if (!newName) {
      toast.warning('Nama stasiun tidak boleh kosong.');
      return;
    }
    const targetId = selectedNodeIdDraft ? String(selectedNodeIdDraft).trim() : selectedNode.id;

    try {
      await api.put(`/api/edit-node/${encodeURIComponent(selectedNode.id)}`, {
        newId: targetId,
        latitude: selectedNode.latitude,
        longitude: selectedNode.longitude,
        name: newName,
      });
      await loadMapData();
      setSelectedNode(null);
      toast.success(`Stasiun "${newName}" berhasil diperbarui.`);
    } catch (error) {
      console.error('Error editing node:', error);
      toast.error(error.response?.data?.error || 'Gagal memperbarui stasiun.');
    }
  };

  const handleDeleteNode = async () => {
    if (!editMode || !selectedNode) return;
    const nodeIdToDelete = selectedNode.id;
    const nodeName = selectedNode.name;

    const ok = await confirm({
      title: 'Hapus Stasiun',
      message: `Hapus stasiun "${nodeName}" (ID: ${nodeIdToDelete}) dari peta?`,
      confirmText: 'Hapus Stasiun',
      cancelText: 'Batal',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      const response = await api.delete(`/api/delete-node/${encodeURIComponent(nodeIdToDelete)}`);
      if (response.data.success) {
        setMapData((prev) => prev.filter((n) => String(n.id) !== String(nodeIdToDelete)));
        setSelectedNode(null);
        toast.success(`Stasiun "${nodeName}" dihapus.`);
      }
    } catch (error) {
      console.error('Error deleting node:', error);
      toast.error('Gagal menghapus stasiun.');
    }
  };

  const handleDeleteUser = async (userId, userName) => {
    const ok = await confirm({
      title: 'Hapus Data Pekerja',
      message: `Hapus "${userName}" dari daftar pekerja aktif?`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await api.delete(`/api/users/${userId}`);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      toast.success(`"${userName}" dihapus.`);
    } catch (error) {
      console.error('Error deleting user:', error);
      toast.error('Gagal menghapus pekerja.');
    }
  };

  const handleClearAllUsers = async () => {
    const ok = await confirm({
      title: 'Hapus Semua Pekerja',
      message: 'Yakin ingin menghapus seluruh daftar pekerja/helm?',
      detail: 'Tindakan ini tidak dapat dibatalkan. Data baru akan muncul kembali jika perangkat mengirim sinyal.',
      confirmText: 'Hapus Semua',
      cancelText: 'Batal',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await api.delete('/api/users');
      setUsers([]);
      setShowUserManager(false);
      toast.success('Seluruh daftar pekerja dibersihkan.');
    } catch (error) {
      console.error('Error clearing users:', error);
      toast.error('Gagal menghapus semua pekerja.');
    }
  };

  const handleSave = async () => {
    if (savingMap) return;
    setSavingMap(true);
    try {
      await api.post('/api/safety-data', { mapData, mapId: uploadedMapId ?? null });
      await loadMapData();
      toast.success('Sinkronisasi peta dan stasiun berhasil disimpan.');
    } catch (error) {
      console.error('Error saving map data:', error);
      toast.error(error.response?.data?.error || 'Gagal menyimpan data peta.');
    } finally {
      setSavingMap(false);
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.src = objectUrl;

    img.onload = async () => {
      const aspectRatio = img.width / img.height;
      URL.revokeObjectURL(objectUrl);

      const centerLat = -2.5;
      const centerLng = 115.0;
      const latSpan = 0.4;
      const lngSpan = latSpan * aspectRatio;
      const newBounds = [
        [centerLat - latSpan / 2, centerLng - lngSpan / 2],
        [centerLat + latSpan / 2, centerLng + lngSpan / 2],
      ];

      const formData = new FormData();
      formData.append('bounds', JSON.stringify(newBounds));
      formData.append('mapImage', file);

      try {
        const response = await api.post('/api/upload-map', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setUploadedMapId(response.data.mapId);
        setMapImage(response.data.imagePath);
        setMapBounds(response.data.bounds);
        toast.success('Gambar peta berhasil diunggah dan disesuaikan rasio aspeknya.');
      } catch (error) {
        console.error('Error uploading map image:', error);
        toast.error(error.response?.data?.error || 'Gagal mengunggah gambar peta.');
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      toast.error('File gambar tidak valid.');
    };
  };

  const focusNodeOnMap = (node) => {
    setSelectedNode(node);
    setSelectedNodeNameDraft(node.name || '');
    setSelectedNodeIdDraft(String(node.id ?? ''));
    setTempNode(null);
    setActiveTab('view');
    if (isMapAlive(mapInstanceRef.current)) {
      try {
        mapInstanceRef.current.setView([node.latitude, node.longitude], 15, { animate: false });
      } catch (e) {}
    }
  };

  return (
    <div className="ms-page map-editor-page">
      {/* Compact Page Bar */}
      <header className="ms-page-bar">
        <div className="ms-page-bar-left">
          <div className="ms-page-title-row">
            <h1>Map Editor</h1>
            <span className="me-meta-pill ms-tabular">{mapData.length} Stasiun</span>
            <span className="me-meta-pill safe ms-tabular">{users.length} Pekerja</span>
            <span className="me-meta-pill">{editMode ? 'Mode Edit' : 'Terkunci'}</span>
          </div>
          <p className="ms-page-sub">Atur gambar denah tambang, titik stasiun checkpoint LoRa, dan posisi node.</p>
        </div>

        <div className="ms-page-bar-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleImageUpload}
            disabled={!editMode}
            hidden
          />

          <button
            type="button"
            className="ms-btn ms-btn-primary"
            onClick={handleSave}
            disabled={savingMap}
          >
            <Icon name="check" size={15} />
            <span>{savingMap ? 'Menyimpan...' : 'Simpan'}</span>
          </button>

          <ActionMenu
            label="Opsi editor peta"
            items={[
              {
                label: editMode ? 'Kunci Peta (Mode Lihat)' : 'Aktifkan Mode Edit',
                icon: editMode ? 'lock' : 'unlock',
                hint: editMode ? 'Edit' : 'Lihat',
                onClick: () => {
                  setEditMode((prev) => {
                    const next = !prev;
                    if (!next) {
                      setActiveTab('view');
                      setTempNode(null);
                    }
                    return next;
                  });
                },
              },
              {
                label: 'Upload Gambar Peta',
                icon: 'upload-cloud',
                disabled: !editMode,
                onClick: () => fileInputRef.current?.click(),
              },
              {
                label: 'Kelola Pekerja Terdaftar',
                icon: 'users',
                hint: String(users.length),
                dividerBefore: true,
                onClick: () => setShowUserManager(true),
              },
            ]}
          />
        </div>
      </header>

      {/* Full-Height 2-Pane Split Workspace: Left Canvas + Right Inspector (310px) */}
      <div className="me-workspace">
        <div className="me-canvas-card">
          {!editMode && (
            <div className="me-canvas-banner locked">
              <Icon name="lock" size={13} /> Mode Lihat — aktifkan mode Edit untuk menambah atau menggeser stasiun.
            </div>
          )}
          {editMode && activeTab === 'add' && !tempNode && (
            <div className="me-canvas-banner adding">
              <Icon name="map-pin" size={13} /> Klik posisi mana saja di peta untuk meletakkan stasiun baru.
            </div>
          )}
          <div ref={mapRef} className="me-leaflet-canvas"></div>
        </div>

        {/* Fixed Right Inspector Panel */}
        <aside className="me-inspector-panel" aria-label="Inspector Stasiun">
          {/* Top Action / Form Section */}
          <div className="me-inspector-section">
            <div className="me-inspector-head">
              <h3>
                {tempNode
                  ? 'Tambah Stasiun'
                  : selectedNode
                    ? `Edit Stasiun #${selectedNode.id}`
                    : 'Inspector Stasiun'}
              </h3>
              {!tempNode && (
                <button
                  type="button"
                  className={`ms-btn ms-btn-sm ${activeTab === 'add' ? 'ms-btn-danger' : 'ms-btn-safety'}`}
                  disabled={!editMode}
                  onClick={() => {
                    if (activeTab === 'add') {
                      setActiveTab('view');
                      setTempNode(null);
                    } else {
                      setActiveTab('add');
                      setSelectedNode(null);
                    }
                  }}
                >
                  <Icon name={activeTab === 'add' ? 'x' : 'plus'} size={13} />
                  <span>{activeTab === 'add' ? 'Batal' : 'Tambah'}</span>
                </button>
              )}
            </div>

            {tempNode ? (
              <div className="me-form-body">
                <div className="me-field">
                  <label>ID Stasiun / Node</label>
                  <input
                    type="text"
                    value={tempNode.customId || ''}
                    onChange={(e) => setTempNode({ ...tempNode, customId: e.target.value })}
                    placeholder="Contoh: PosA, ST-01, 100"
                    disabled={!editMode}
                  />
                </div>
                <div className="me-field">
                  <label>Nama Stasiun</label>
                  <input
                    type="text"
                    value={tempNode.name}
                    onChange={(e) => setTempNode({ ...tempNode, name: e.target.value })}
                    placeholder="Contoh: Pos Pantau A"
                    autoFocus
                    disabled={!editMode}
                  />
                </div>
                <div className="me-coords ms-tabular">
                  <span>Lat: {tempNode.latitude.toFixed(5)}</span>
                  <span>Lng: {tempNode.longitude.toFixed(5)}</span>
                </div>
                <div className="me-form-actions">
                  <button type="button" className="ms-btn ms-btn-ghost" onClick={() => setTempNode(null)}>
                    Batal
                  </button>
                  <button type="button" className="ms-btn ms-btn-primary" onClick={handleAddNodeSubmit} disabled={!editMode}>
                    Buat Stasiun
                  </button>
                </div>
              </div>
            ) : selectedNode ? (
              <div className="me-form-body">
                <div className="me-field">
                  <label>ID Stasiun / Node</label>
                  <input
                    type="text"
                    value={selectedNodeIdDraft}
                    onChange={(e) => setSelectedNodeIdDraft(e.target.value)}
                    disabled={!editMode}
                  />
                </div>
                <div className="me-field">
                  <label>Nama Stasiun</label>
                  <input
                    type="text"
                    value={selectedNodeNameDraft}
                    onChange={(e) => setSelectedNodeNameDraft(e.target.value)}
                    disabled={!editMode}
                  />
                </div>
                <div className="me-coords ms-tabular">
                  <span>Lat: {Number(selectedNode.latitude).toFixed(5)}</span>
                  <span>Lng: {Number(selectedNode.longitude).toFixed(5)}</span>
                </div>
                <div className="me-form-actions">
                  <button type="button" className="ms-btn ms-btn-danger" onClick={handleDeleteNode} disabled={!editMode}>
                    <Icon name="trash" size={14} /> Hapus
                  </button>
                  <button type="button" className="ms-btn ms-btn-primary" onClick={handleEditNodeSubmit} disabled={!editMode}>
                    Simpan
                  </button>
                </div>
              </div>
            ) : (
              <p className="me-inspector-hint">
                {activeTab === 'add'
                  ? 'Klik area peta di kiri untuk menentukan titik stasiun baru.'
                  : 'Pilih stasiun dari daftar di bawah atau klik marker di peta untuk mengubah posisi & nama.'}
              </p>
            )}
          </div>

          {/* Station List */}
          <div className="me-inspector-list-section">
            <div className="me-inspector-head">
              <h3>Daftar Stasiun ({mapData.length})</h3>
            </div>
            <div className="me-station-list">
              {mapData.length === 0 ? (
                <div className="me-empty-list">
                  Belum ada stasiun. Klik <strong>Tambah</strong> lalu klik peta.
                </div>
              ) : (
                mapData.map((node) => {
                  const isSel = selectedNode && String(selectedNode.id) === String(node.id);
                  return (
                    <button
                      type="button"
                      key={node.id}
                      className={`me-station-item ${isSel ? 'selected' : ''}`}
                      onClick={() => focusNodeOnMap(node)}
                    >
                      <div className="me-si-top">
                        <strong>{node.name}</strong>
                        <span className="me-si-id ms-tabular">#{node.id}</span>
                      </div>
                      <span className="me-si-coords ms-tabular">
                        {Number(node.latitude).toFixed(4)}, {Number(node.longitude).toFixed(4)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* User Manager Modal */}
      {showUserManager && (
        <div className="me-modal-overlay" onClick={() => setShowUserManager(false)}>
          <div className="me-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="me-modal-head">
              <h3>Kelola Pekerja Terdaftar ({users.length})</h3>
              <button type="button" className="me-modal-close" onClick={() => setShowUserManager(false)} aria-label="Tutup">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="me-modal-body">
              {users.length === 0 ? (
                <div className="me-empty-list">Belum ada pekerja terdaftar.</div>
              ) : (
                <table className="me-user-table">
                  <thead>
                    <tr>
                      <th>Nama</th>
                      <th>Lokasi</th>
                      <th>Status</th>
                      <th style={{ width: 52, textAlign: 'right' }}>Hapus</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => {
                      const offline = !user.last_data_time || (Date.now() - new Date(user.last_data_time).getTime() > 15000);
                      return (
                        <tr key={user.id}>
                          <td>{user.name}</td>
                          <td>{user.location || '-'}</td>
                          <td>
                            <span className={`me-u-status ${offline ? 'off' : 'on'}`}>
                              {offline ? 'Offline' : 'Online'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="me-u-del-btn"
                              onClick={() => handleDeleteUser(user.id, user.name)}
                              title="Hapus pekerja"
                            >
                              <Icon name="trash" size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <div className="me-modal-foot">
              {users.length > 0 && (
                <button type="button" className="ms-btn ms-btn-danger" onClick={handleClearAllUsers}>
                  <Icon name="trash" size={14} /> Hapus Semua
                </button>
              )}
              <button type="button" className="ms-btn ms-btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => setShowUserManager(false)}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MapEditor;
