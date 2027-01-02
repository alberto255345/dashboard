import { useState, useRef, useCallback, useEffect } from "react";
import type { MouseEvent } from "react";
import NavigationBar from "./Navbar";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import axios from "axios";
import { useLongPress } from "use-long-press";

export default function App() {
  const [progress, setProgress] = useState(0);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const holdTime = 3000; // 3 seconds
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);

  const stopProgress = useCallback(() => {
    if (intervalRef.current !== null) clearInterval(intervalRef.current);
    intervalRef.current = null;
    setProgress(0);
  }, []);

  useEffect(() => () => {
    if (intervalRef.current !== null) clearInterval(intervalRef.current);
  }, []);

  const handleContextMenu = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
  };

  const updateProgressBar = () => {
    const elapsedTime = Date.now() - startTimeRef.current;
    const progressValue = Math.min((elapsedTime / holdTime) * 100, 100);
    setProgress(progressValue);
  };

  const sendOpenRequest = useCallback(async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const response = await axios.post("/api/gate/open", undefined, {
        timeout: 12000,
      });
      if (response.data?.ok === true) {
        toast.success("Comando aceito pelo eWeLink.");
      } else {
        toast.error("Não foi possível confirmar o comando.");
      }
    } catch (error) {
      if (axios.isAxiosError(error)) {
        toast.error(error.response?.data?.message || "Verifique o portão antes de tentar novamente.");
      } else {
        toast.error("Não foi possível confirmar o comando.");
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, []);

  const callback = useCallback(() => {
    stopProgress();
    void sendOpenRequest();
  }, [sendOpenRequest, stopProgress]);

  const bind = useLongPress(!sending ? callback : null, {
    onStart: () => {
      startTimeRef.current = Date.now();
      if (intervalRef.current !== null) clearInterval(intervalRef.current);
      intervalRef.current = setInterval(updateProgressBar, 10); // Update every 10ms
    },
    onFinish: stopProgress,
    onCancel: stopProgress,
    threshold: holdTime,
    cancelOnMovement: 500,
  });

  return (
    <main className="portal">
      <NavigationBar />
      <h1>Acesso à garagem</h1>
      <button
        type="button"
        className="gate-button"
        disabled={sending}
        aria-describedby="gate-hint"
        onContextMenu={handleContextMenu}
        {...bind()}
      >
        <span className="gate-progress" style={{ transform: `scaleX(${progress / 100})` }} aria-hidden="true" />
        {sending ? "Enviando comando…" : "Abrir portão"}
      </button>
      <p className="gate-hint" id="gate-hint">Segure por 3 segundos</p>
      <ToastContainer />
    </main>
  );
}
