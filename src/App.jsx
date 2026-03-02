import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";
const MAX_PDF_SIZE_BYTES = 30 * 1024 * 1024;
const USER_IDS = ["user1", "user2", "user3"];

const DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeStyle: "short",
});

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, options);
  if (!response.ok) {
    let message = "Request failed";
    try {
      const data = await response.json();
      message = data.error ?? message;
    } catch {
      // ignore non-json errors
    }
    throw new Error(message);
  }
  return response.json();
}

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

  const sortedDocuments = useMemo(() => sortDocuments(documents, sortMode), [documents, sortMode]);

  const fetchAvailableDevices = useCallback(async () => {
    setIsDeviceLoading(true);
    try {
      const data = await apiRequest("/api/devices");
      const ids = (data.devices ?? [])
        .map((device) => (typeof device?.id === "string" ? device.id.trim() : ""))
        .filter(Boolean);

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

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <p className="kicker">Offline PDF System</p>
          <h1>Управление документами</h1>
        </div>

        <div className="sync-panel">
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
