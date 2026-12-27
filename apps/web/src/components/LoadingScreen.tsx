import { getMessages } from "@/i18n/messages";
import "./LoadingScreen.css";

export function LoadingScreen() {
  const { app } = getMessages();
  return (
    <div className="nook-loading" role="status">
      <span className="sr-only">{app.loading}</span>
      <div className="nook-loading__scene" aria-hidden="true">
        <span className="nook-loading__cat" />
        <strong>{app.name.toUpperCase()}</strong>
        <span className="nook-loading__dots"><i /><i /><i /></span>
      </div>
    </div>
  );
}
