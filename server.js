const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const OBSWebSocket = require("obs-websocket-js").default;
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));

const obs = new OBSWebSocket();

(async () => {
  try {
    await obs.connect("ws://localhost:4455", "비밀번호");
    console.log("OBS WebSocket connected");

    obs.on("CurrentProgramSceneChanged", ({ sceneName }) => {
      console.log(`Program 씬 변경: ${sceneName}`);
      io.emit("programSceneChanged", sceneName);
    });

    obs.on("CurrentPreviewSceneChanged", ({ sceneName }) => {
      console.log(`Preview 씬 변경: ${sceneName}`);
      io.emit("previewSceneChanged", sceneName);
    });

    obs.on("CurrentSceneTransitionChanged", ({ transitionName }) => {
      console.log(`전환 효과 변경: ${transitionName}`);
      io.emit("currentTransitionChanged", transitionName);
    });
  } catch (err) {
    console.error("OBS 연결 실패:", err);
  }
})();

io.on("connection", async (socket) => {
  console.log("클라이언트 연결됨");

  try {
    const { scenes } = await obs.call("GetSceneList");
    const sceneNames = scenes.map((s) => s.sceneName);
    socket.emit("sceneList", sceneNames);

    const { sceneName: currentPreviewScene } = await obs.call(
      "GetCurrentPreviewScene"
    );
    socket.emit("currentPreviewScene", currentPreviewScene);
    console.log(`현재 Preview 씬 (${socket.id}): ${currentPreviewScene}`);

    const { sceneName: currentProgramScene } = await obs.call(
      "GetCurrentProgramScene"
    );
    socket.emit("currentProgramScene", currentProgramScene);
    console.log(`현재 Program 씬 (${socket.id}): ${currentProgramScene}`);

    const { transitions } = await obs.call("GetSceneTransitionList");
    const transitionNames = transitions.map((t) => t.transitionName);
    socket.emit("transitionList", transitionNames);
    console.log(`전환 효과 목록 (${socket.id}): ${transitionNames.join(", ")}`);

    const { currentSceneTransitionName } = await obs.call(
      "GetCurrentSceneTransition"
    );
    socket.emit("currentTransition", currentSceneTransitionName);
    console.log(`현재 전환 효과 (${socket.id}): ${currentSceneTransitionName}`);
  } catch (err) {
    console.error("초기 데이터 불러오기 실패:", err);
  }

  socket.on("switchPreview", async (sceneName) => {
    try {
      await obs.call("SetCurrentPreviewScene", { sceneName });
      console.log(`Preview → ${sceneName}`);
    } catch (err) {
      console.error("Preview 씬 전환 오류:", err);
    }
  });

  socket.on("switchProgram", async (sceneName) => {
    try {
      // 이 함수는 이제 index.html에서 직접 호출되지 않습니다.
      // 대신 switchProgramWithFirstTransition이 사용됩니다.
      await obs.call("SetCurrentProgramScene", { sceneName });
      console.log(`Program → ${sceneName}`);
    } catch (err) {
      console.error("Program 씬 전환 오류:", err);
    }
  });

  socket.on("take", async () => {
    try {
      await obs.call("TriggerStudioModeTransition");
      console.log("TAKE! Preview → Program");
    } catch (err) {
      console.error("TAKE 전환 오류:", err);
    }
  });

  socket.on("setTransition", async (transitionName) => {
    try {
      await obs.call("SetCurrentSceneTransition", { transitionName });
      console.log(`🔄 전환 효과 설정: ${transitionName}`);
    } catch (err) {
      console.error("전환 효과 설정 오류:", err);
    }
  });

  socket.on("triggerTransitionAndTake", async ({ transitionName }) => {
    try {
      console.log(`먼저 전환 효과 설정: ${transitionName}`);
      await obs.call("SetCurrentSceneTransition", { transitionName });
      console.log(`이어서 TAKE 실행!`);
      await obs.call("TriggerStudioModeTransition");
    } catch (err) {
      console.error(`특정 전환 효과 실행 오류 (${transitionName}):`, err);
    }
  });

  // 새로운: PGM 버튼 클릭 시 첫 번째 전환 효과로 Program 전환
  socket.on("switchProgramWithFirstTransition", async ({ sceneName }) => {
    try {
      const { transitions } = await obs.call("GetSceneTransitionList");
      if (transitions.length > 0) {
        const firstTransitionName = transitions[0].transitionName;
        console.log(`${sceneName} 씬을 Preview로 설정`);
        await obs.call("SetCurrentPreviewScene", { sceneName });
        console.log(`전환 효과를 '${firstTransitionName}'으로 설정`);
        await obs.call("SetCurrentSceneTransition", {
          transitionName: firstTransitionName,
        });
        console.log(`🎬 '${firstTransitionName}' 효과로 TAKE 실행!`);
        await obs.call("TriggerStudioModeTransition");
      } else {
        console.warn(
          "경고: 사용 가능한 전환 효과가 없습니다. 직접 Program 씬을 전환합니다."
        );
        await obs.call("SetCurrentProgramScene", { sceneName });
      }
    } catch (err) {
      console.error(`PGM 첫 번째 전환 오류 (${sceneName}):`, err);
    }
  });

  socket.on("disconnect", () => {
    console.log("클라이언트 연결 해제됨");
  });
});

server.listen(3000, () => {
  console.log("서버 실행 중: http://localhost:3000");
});
