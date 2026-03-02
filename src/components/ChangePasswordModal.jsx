import { useState } from "react";
import { apiRequest } from "../api/client.js";

export default function ChangePasswordModal({ onClose, onSuccess }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (newPassword.length < 4) {
      setError("Новый пароль должен быть не короче 4 символов.");
      return;
    }
    if (newPassword !== repeatPassword) {
      setError("Новый пароль и повтор не совпадают.");
      return;
    }

    setBusy(true);
    try {
      await apiRequest("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сменить пароль");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <h2>Сменить пароль</h2>
          <button className="ghost" onClick={onClose} aria-label="Закрыть">
            Закрыть
          </button>
        </div>
        {error && <div className="error-card">{error}</div>}
        <form onSubmit={handleSubmit} className="modal-form">
          <label>
            Текущий пароль
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <label>
            Новый пароль
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            Повтор нового пароля
            <input
              type="password"
              value={repeatPassword}
              onChange={(event) => setRepeatPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <div className="modal-actions">
            <button type="button" className="ghost" onClick={onClose} disabled={busy}>
              Отмена
            </button>
            <button type="submit" disabled={busy}>
              {busy ? "Сохраняем..." : "Сохранить"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
