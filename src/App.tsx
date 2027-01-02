/* eslint-disable @typescript-eslint/no-unused-vars */
import * as React from "react";
import { useState, useRef, useCallback, useEffect } from "react";
import Grid from "@mui/material/Grid";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import axios from "axios";
import { useLongPress } from "use-long-press";

interface ButtonUsageProps {
  style: React.CSSProperties; // Definindo o tipo para CSSProperties
}

const ButtonUsage: React.FC<ButtonUsageProps> = ({ style }) => {
  const [progress, setProgress] = useState(0);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const progressBarContainerRef = useRef<HTMLDivElement>(null);
  const holdTime = 3000; // 3 seconds
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isActive, setIsActive] = useState<boolean>(false);
  const startTimeRef = useRef<number>(0);

  const stopProgress = useCallback(() => {
    if (intervalRef.current !== null) clearInterval(intervalRef.current);
    intervalRef.current = null;
    setProgress(0);
    setIsActive(false);
  }, []);

  useEffect(() => () => {
    if (intervalRef.current !== null) clearInterval(intervalRef.current);
  }, []);

  const handleContextMenu = (event: React.MouseEvent) => {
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
      setIsActive(true);
    },
    onFinish: stopProgress,
    onCancel: stopProgress,
    threshold: holdTime,
    cancelOnMovement: 500,
  });

  return (
    <main id="app" style={style}>
      <Grid item style={{ display: "grid" }}>
        <label style={{ color: "white" }}>
          Para abrir, mantenha pressionado por 3 segundos.
        </label>
        <button disabled={sending} className={isActive ? 'active' : ''} style={{ marginTop: "25px" }} onContextMenu={handleContextMenu} {...bind()}>
          <span className="text">Abrir Portão</span>
          <span className="shimmer"></span>
        </button>
        <div
          id="progressBarContainer"
          ref={progressBarContainerRef}
          style={{
            display: progress > 0 ? "block" : "none",
            width: "100%",
            backgroundColor: "#e0e0e0",
            height: "30px",
            marginTop: "10px",
          }}
        >
          <div
            id="progressBar"
            style={{
              width: `${progress}%`,
              height: "100%",
              backgroundColor: "#76c7c0",
            }}
          ></div>
        </div>
      </Grid>
      <ToastContainer />
    </main>
  );
};

export default ButtonUsage;

