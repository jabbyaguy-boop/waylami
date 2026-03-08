// Variables
let localStream;
let peer;
let dataConn; 
let handDetector;
let recognition; // For Speech-to-Text
let isSignOn = false;
let isVoiceOn = false;
let myPeerId = null; 

// DOM Elements
const localVideo = document.getElementById('localVideo');
const signCaption = document.getElementById('signCaption');       
const remoteSignCaption = document.getElementById('remoteSignCaption'); 
const speechCaption = document.getElementById('speechCaption');
const remoteSpeechCaption = document.getElementById('remoteSpeechCaption'); // NEW
const distanceCaption = document.getElementById('distanceCaption'); 
const statusDiv = document.getElementById('status');
const canvas = document.getElementById('overlayCanvas');
const copyBtn = document.getElementById('copyIdBtn');
const chatLog = document.getElementById('chatLog');
const chatInput = document.getElementById('chatInput');
const ctx = canvas.getContext('2d');

function updateStatus(msg) {
    if (statusDiv) statusDiv.textContent = msg;
    console.log(msg);
}

// --- PEERJS SETUP ---
function initPeer() {
    peer = new Peer(); 

    peer.on('open', (id) => {
        myPeerId = id;
        updateStatus("Your ID: " + id);
        if (copyBtn) copyBtn.style.display = "inline-block";
    });

    peer.on('connection', (conn) => {
        dataConn = conn;
        setupDataListeners();
        updateStatus("Connected to Remote User!");
    });

    peer.on('error', (err) => {
        updateStatus("Connection Error: " + err.type);
    });
}

function setupDataListeners() {
    dataConn.on('data', (data) => {
        // Handle incoming Signs
        if (data.type === 'sign') {
            remoteSignCaption.textContent = data.value;
            remoteSignCaption.style.color = "#FFD700"; 
        }
        // Handle incoming Speech - UPDATED to use remote box
        if (data.type === 'speech') {
            remoteSpeechCaption.textContent = data.value;
            remoteSpeechCaption.style.color = "#00D2FF";
        }
        // Handle incoming Text Chat
        if (data.type === 'chat') {
            appendMessage("Remote", data.value);
        }
    });
}

// --- CHAT LOGIC ---
function appendMessage(sender, text) {
    const msgEl = document.createElement('p');
    msgEl.style.margin = "5px 0";
    msgEl.style.fontSize = "14px";
    
    if (sender === "You") {
        msgEl.innerHTML = `<b style="color: #4CAF50;">${sender}:</b> ${text}`;
    } else {
        msgEl.innerHTML = `<b style="color: #00D2FF;">${sender}:</b> ${text}`;
    }
    
    chatLog.appendChild(msgEl);
    chatLog.scrollTop = chatLog.scrollHeight; // Auto-scroll to bottom
}

function sendChatMessage() {
    const message = chatInput.value.trim();
    if (message && dataConn && dataConn.open) {
        dataConn.send({ type: 'chat', value: message });
        appendMessage("You", message);
        chatInput.value = "";
    } else if (!dataConn || !dataConn.open) {
        alert("Connect to a user first!");
    }
}

// --- VOICE (SPEECH TO TEXT) LOGIC ---
function initSpeech() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        updateStatus("Voice not supported in this browser.");
        return;
    }

    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
        }
        
        // This sets YOUR local box
        speechCaption.textContent = transcript;
        
        if (dataConn && dataConn.open) {
            dataConn.send({ type: 'speech', value: transcript });
        }
    };

    recognition.onerror = (err) => console.error("Speech Error:", err);
    recognition.onend = () => { if (isVoiceOn) recognition.start(); };
}

function toggleVoice() {
    isVoiceOn = !isVoiceOn;
    const btn = document.getElementById('toggleVoice');
    
    if (isVoiceOn) {
        if (!recognition) initSpeech();
        recognition.start();
        btn.textContent = "🎤 Voice: ON";
        btn.style.background = "#4CAF50";
    } else {
        if (recognition) recognition.stop();
        btn.textContent = "🎤 Voice: OFF";
        btn.style.background = "";
    }
}

// --- COPY ID LOGIC ---
if (copyBtn) {
    copyBtn.addEventListener('click', () => {
        if (!myPeerId) return;
        navigator.clipboard.writeText(myPeerId).then(() => {
            const originalText = copyBtn.textContent;
            copyBtn.textContent = "✅ Copied!";
            setTimeout(() => { copyBtn.textContent = originalText; }, 2000);
        });
    });
}

// --- VIDEO & AI SETUP ---
async function startLocalVideo() {
    try {
        localStream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480, facingMode: "user" },
            audio: true
        });
        localVideo.srcObject = localStream;
        updateStatus("Camera ready!");
        initPeer(); 
    } catch (err) {
        updateStatus("Camera error: " + err.message);
    }
}

async function initHandDetection() {
    updateStatus("Loading AI Model...");
    const model = handPoseDetection.SupportedModels.MediaPipeHands;
    const detectorConfig = { runtime: 'tfjs', modelType: 'full', maxHands: 1 };
    handDetector = await handPoseDetection.createDetector(model, detectorConfig);
    updateStatus("AI Loaded! Wave your hand.");
}

function toggleSign() {
    isSignOn = !isSignOn;
    const btn = document.getElementById('toggleSign');
    if (isSignOn) {
        btn.textContent = "Sign & Distance: ON";
        if (!handDetector) initHandDetection().then(() => detectHands());
        else detectHands();
    } else {
        btn.textContent = "Sign & Distance: OFF";
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        signCaption.textContent = "Detection stopped.";
    }
}

// --- CORE DETECTION LOOP ---
async function detectHands() {
    if (!isSignOn || !handDetector || !localVideo) return;

    if (localVideo.readyState === 4) {
        if (canvas.width !== localVideo.videoWidth) {
            canvas.width = localVideo.videoWidth;
            canvas.height = localVideo.videoHeight;
        }

        const hands = await handDetector.estimateHands(localVideo, { flipHorizontal: false });
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (hands && hands.length > 0) {
            const keypoints = hands[0].keypoints;
            const xCoords = keypoints.map(k => k.x);
            const yCoords = keypoints.map(k => k.y);
            const minX = Math.min(...xCoords);
            const maxX = Math.max(...xCoords);
            const minY = Math.min(...yCoords);
            const maxY = Math.max(...yCoords);
            const handWidth = maxX - minX;

            let color = handWidth > 130 && handWidth < 210 ? "#00FF00" : "#FFFF00";
            distanceCaption.textContent = handWidth > 130 && handWidth < 210 ? "Perfect Distance" : "Adjust Distance";
            distanceCaption.style.color = color;

            ctx.strokeStyle = color;
            ctx.lineWidth = 4;
            ctx.strokeRect(minX - 15, minY - 15, (maxX - minX) + 30, (maxY - minY) + 30);

            const gesture = detectGesture(keypoints);
            if (gesture) {
                signCaption.textContent = gesture;
                if (dataConn && dataConn.open) {
                    dataConn.send({ type: 'sign', value: gesture });
                }
                ctx.fillStyle = "#00D2FF";
                ctx.font = "bold 40px Arial";
                ctx.fillText(gesture, minX, minY - 40);
            }
        }
    }
    requestAnimationFrame(detectHands);
}

// --- GESTURE LOGIC ---
function detectGesture(posList) {
    if (posList.length < 21) return null;
    let fingers = [];
    const finger_dip = [6, 10, 14, 18], finger_pip = [7, 11, 15, 19], finger_tip = [8, 12, 16, 20];
    for (let i = 0; i < 4; i++) {
        if (posList[finger_tip[i]].x + 25 < posList[finger_dip[i]].x) fingers.push(0.25);
        else if (posList[finger_tip[i]].y > posList[finger_dip[i]].y) fingers.push(0);
        else if (posList[finger_tip[i]].y < posList[finger_pip[i]].y) fingers.push(1);
        else fingers.push(0.5);
    }
    const countOnes = fingers.filter(f => f === 1).length;
    const countZeros = fingers.filter(f => f === 0).length;

    if (posList[4].y < posList[3].y && countZeros === 4) return "A";
    if (posList[3].x > posList[4].x && countOnes === 4) return "B";
    if (posList[3].x > posList[6].x && fingers.includes(0.5)) return "C";
    if (fingers[0] === 1 && countZeros === 3) return "D";
    if (fingers[0] === 1 && countZeros === 3 && posList[3].x < posList[4].x) return "L";
    if (countZeros === 3 && fingers[3] === 1) return "Y";
    if (countOnes === 2 && posList[8].y < posList[6].y && posList[12].y < posList[10].y) return "V";
    if (countOnes === 4) return "HI";
    return null;
}

// --- CONTROLS ---
document.getElementById('joinCall').addEventListener('click', () => {
    const remoteId = document.getElementById('roomId').value;
    if (!remoteId) return alert("Enter an ID");
    dataConn = peer.connect(remoteId);
    setupDataListeners();
});

document.getElementById('sendChat').addEventListener('click', sendChatMessage);
chatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendChatMessage(); });

document.getElementById('toggleVoice').addEventListener('click', toggleVoice);
document.getElementById('toggleSign').addEventListener('click', toggleSign);
document.getElementById('endCall').addEventListener('click', () => location.reload());

startLocalVideo();