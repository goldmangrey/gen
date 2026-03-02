import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import { apiRequest } from "./api/client.js";
import { useAuth } from "./auth/AuthContext.jsx";
import ChangePasswordModal from "./components/ChangePasswordModal.jsx";
const MAX_PDF_SIZE_BYTES = 30 * 1024 * 1024;
const USER_IDS = ["user1", "user2", "user3"];

const DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeStyle: "short",
});

function getUserStatusClass(status) {
  if (status.isAcknowledged) return "dot dot-ack";
  if (status.progress > 0) return "dot dot-progress";
  return "dot dot-empty";
}

function normalizeAndValidateFiles(fileList) {
  const files = Array.from(fileList ?? []);
  const invalid = files.find(
    (file) => !file.name.toLowerCase().endsWith(".pdf") || file.size > MAX_PDF_SIZE_BYTES,
  );

  if (invalid) {
    const reason = invalid.size > MAX_PDF_SIZE_BYTES
      ? `Превышен размер 30MB: ${invalid.name}`
      : `Поддерживаются только PDF: ${invalid.name}`;
    throw new Error(reason);
  }

  return files;
}

function sortDocuments(documents, sortMode) {
  const next = [...documents];
  next.sort((a, b) => {
    if (sortMode === "name") {
      return a.displayName.localeCompare(b.displayName, "ru");
    }
    return new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime();
  });
  return next;
}

function App() {
  const { user, setUser } = useAuth();
  const [deviceId, setDeviceId] = useState("");
  const [isDeviceLoading, setIsDeviceLoading] = useState(true);
  const [documents, setDocuments] = useState([]);
  const [sortMode, setSortMode] = useState("date");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [syncState, setSyncState] = useState({
    status: "idle",
    message: "",
  });
  const [isSyncSubmitting, setIsSyncSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [editingDocId, setEditingDocId] = useState(null);
  const [editingName, setEditingName] = useState("");
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState("");

  const sortedDocuments = useMemo(() => sortDocuments(documents, sortMode), [documents, sortMode]);

  const fetchAvailableDevices = useCallback(async () => {
    setIsDeviceLoading(true);
    try {
      const data = await apiRequest("/api/devices");
      const nextDevices = (data.devices ?? [])
        .map((device) => ({
          id: typeof device?.id === "string" ? device.id.trim() : "",
          name: typeof device?.name === "string" ? device.name.trim() : "",
          lastSyncAt: device?.lastSyncAt ?? null,
        }))
        .filter((device) => device.id);
      const ids = nextDevices.map((device) => device.id);

      if (!ids.length) {
        setDeviceId("");
        setError("Нет зарегистрированных устройств. Откройте приложение на планшете и выполните синхронизацию.");
        return;
      }

      setDeviceId((current) => (current && ids.includes(current) ? current : ids[0]));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось получить список устройств");
    } finally {
      setIsDeviceLoading(false);
    }
  }, []);

  const fetchDocuments = useCallback(async () => {
    if (!deviceId) {
      setDocuments([]);
      return [];
    }

    setLoading(true);
    setError("");

    try {
      const data = await apiRequest(`/api/documents?deviceId=${encodeURIComponent(deviceId)}`);
      const nextDocuments = data.documents ?? [];
      setDocuments(nextDocuments);
      return nextDocuments;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
      return [];
    } finally {
      setLoading(false);
    }
  }, [deviceId]);

  useEffect(() => {
    void fetchAvailableDevices();
  }, [fetchAvailableDevices]);

  useEffect(() => {
    if (!isDeviceLoading) {
      void fetchDocuments();
    }
  }, [fetchDocuments, isDeviceLoading]);

  async function onUpload(fileList) {
    try {
      const files = normalizeAndValidateFiles(fileList);
      if (!files.length) return;

      setUploading(true);
      setError("");
      const formData = new FormData();
      files.forEach((file) => formData.append("files", file));

      await apiRequest("/api/documents", {
        method: "POST",
        body: formData,
      });

      await fetchDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки файлов");
    } finally {
      setUploading(false);
    }
  }

  async function triggerSyncNow() {
    if (!deviceId.trim()) {
      setError("Нет доступного устройства для синхронизации");
      return;
    }

    setIsSyncSubmitting(true);
    setSyncState({ status: "idle", message: "" });
    setError("");

    try {
      const data = await apiRequest("/api/sync/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });

      setSyncState({
        status: "success",
        message: `Синхронизация завершена. Отправлено ${data.outgoingDocuments ?? 0} документов, обновлено ${data.updatedStatuses ?? 0} статусов`,
      });
      await fetchDocuments();
    } catch (err) {
      setSyncState({ status: "error", message: "" });
      setError(err instanceof Error ? err.message : "Ошибка синхронизации");
    } finally {
      setIsSyncSubmitting(false);
    }
  }

  async function saveDisplayName(documentId) {
    const nextName = editingName.trim();
    if (!nextName) {
      setError("Название не может быть пустым");
      return;
    }

    try {
      await apiRequest(`/api/documents/${encodeURIComponent(documentId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: nextName }),
      });
      setEditingDocId(null);
      setEditingName("");
      await fetchDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения названия");
    }
  }

  async function handleLogout() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <p className="kicker">Offline PDF System</p>
          <h1>Управление документами</h1>
          {user && <p className="muted">Вы вошли как {user.username}</p>}
        </div>

        <div className="sync-panel">
          <button
            className="ghost icon-btn"
            onClick={() => {
              setPasswordSuccess("");
              setIsPasswordModalOpen(true);
            }}
            aria-label="Сменить пароль"
            title="Сменить пароль"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 1 1 6 0v3H9zm3 3a2 2 0 0 1 1 3.732V18a1 1 0 1 1-2 0v-1.268A2 2 0 0 1 12 13z"
                fill="currentColor"
              />
            </svg>
          </button>
          <button className="ghost icon-btn" onClick={handleLogout} aria-label="Выйти" title="Выйти">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M10 3h6a2 2 0 0 1 2 2v4h-2V5h-6V3zm0 6h6v6h-6v-2h4v-2h-4V9zm-2 1-3 3 3 3v-2h6v-2H8v-2zM4 5a2 2 0 0 1 2-2h2v2H6v14h2v2H6a2 2 0 0 1-2-2V5z"
                fill="currentColor"
              />
            </svg>
          </button>
          <button
            onClick={() => void triggerSyncNow()}
            disabled={isSyncSubmitting || isDeviceLoading || !deviceId.trim()}
          >
            {isSyncSubmitting ? (
              <span className="sync-btn-loading">
                <span className="spinner" aria-hidden="true" />
                Синхронизация...
              </span>
            ) : (
              "Синхронизировать"
            )}
          </button>
        </div>
      </header>

      {syncState.message && (
        <section className="status-card">
          <strong>{syncState.message}</strong>
        </section>
      )}

      {error && <section className="error-card">{error}</section>}

      <section
        className={`upload-zone ${dragOver ? "drag-over" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          void onUpload(event.dataTransfer.files);
        }}
      >
        <p>Перетащите PDF сюда или загрузите через кнопку</p>
        <input
          id="file-input"
          type="file"
          accept="application/pdf,.pdf"
          multiple
          onChange={(event) => {
            void onUpload(event.target.files);
            event.target.value = "";
          }}
        />
        <label htmlFor="file-input" className="upload-button">
          {uploading ? "Загрузка..." : "Загрузить PDF"}
        </label>
      </section>

      {passwordSuccess && (
        <section className="status-card">
          <strong>{passwordSuccess}</strong>
        </section>
      )}

      {isPasswordModalOpen && (
        <ChangePasswordModal
          onClose={() => setIsPasswordModalOpen(false)}
          onSuccess={() => {
            setIsPasswordModalOpen(false);
            setPasswordSuccess("Пароль успешно изменен.");
          }}
        />
      )}

      <section className="table-wrap">
        <div className="table-toolbar">
          <h2>Документы</h2>
          <label>
            Сортировка
            <select value={sortMode} onChange={(event) => setSortMode(event.target.value)}>
              <option value="date">По дате</option>
              <option value="name">По имени</option>
            </select>
          </label>
        </div>

        {loading ? (
          <p className="muted">Загрузка...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Название</th>
                <th>Оригинал</th>
                <th>Дата</th>
                <th>Синхронизация</th>
                <th>user1</th>
                <th>user2</th>
                <th>user3</th>
              </tr>
            </thead>
            <tbody>
              {sortedDocuments.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    {editingDocId === doc.id ? (
                      <div className="inline-edit">
                        <input
                          value={editingName}
                          onChange={(event) => setEditingName(event.target.value)}
                          autoFocus
                        />
                        <button onClick={() => void saveDisplayName(doc.id)}>Сохранить</button>
                        <button
                          className="ghost"
                          onClick={() => {
                            setEditingDocId(null);
                            setEditingName("");
                          }}
                        >
                          Отмена
                        </button>
                      </div>
                    ) : (
                      <div className="name-cell">
                        <span>{doc.displayName}</span>
                        <button
                          className="icon-btn"
                          onClick={() => {
                            setEditingDocId(doc.id);
                            setEditingName(doc.displayName);
                          }}
                          title="Переименовать"
                        >
                          Edit
                        </button>
                      </div>
                    )}
                  </td>
                  <td>{doc.originalName}</td>
                  <td>{DATE_FORMATTER.format(new Date(doc.uploadDate))}</td>
                  <td>{doc.sync.status}</td>
                  {USER_IDS.map((userId) => (
                    <td key={userId}>
                      <div className="user-status-cell">
                        <span className={getUserStatusClass(doc.users[userId])} />
                        <small>{doc.users[userId].progress}%</small>
                      </div>
                    </td>
                  ))}
                </tr>
              ))}

              {!sortedDocuments.length && (
                <tr>
                  <td colSpan={7} className="muted">
                    Документов пока нет
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

export default App;
