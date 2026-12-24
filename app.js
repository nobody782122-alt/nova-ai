
const $ = (id) => document.getElementById(id);
const messagesEl = $("messages"), welcome = $("welcome"), input = $("promptInput");

let chats = [];
let currentId = null, selectedImage = null, busy = false, recognition = null;
let currentUser = null;

const db = firebase.firestore();

const escapeHTML = (s) => s.replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

function renderFormattedContent(container, text) {
  const blocks = [];
  let html = escapeHTML(text || "");

  html = html.replace(/```([a-zA-Z0-9+#.-]*)\n?([\s\S]*?)```/g, (_, language, code) => {
    const index = blocks.push({ language: language || "Code", code }) - 1;
    return `@@BLOCK${index}@@`;
  });

  html = html.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
  html = html.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\n/g, "<br>");

  blocks.forEach((block, index) => {
    html = html.replace(`@@BLOCK${index}@@`, `
      <div class="code-card">
        <div class="code-header">
          <span>${escapeHTML(block.language)}</span>
          <button class="copy-code" type="button">Copy</button>
        </div>
        <pre><code>${escapeHTML(block.code)}</code></pre>
      </div>
    `);
  });

  container.innerHTML = html;

  container.querySelectorAll(".copy-code").forEach((button, index) => {
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(blocks[index].code);
        button.textContent = "Copied!";
      } catch {
        button.textContent = "Copy failed";
      }
    };
  });

  if (window.MathJax?.typesetPromise) {
    window.MathJax.typesetPromise([container]).catch(() => {});
  }
}

async function saveChats() {
  if (!currentUser || !currentId) return;

  const chat = currentChat();
  if (!chat) return;

  try {
    await db.collection("users")
      .doc(currentUser.uid)
      .collection("chats")
      .doc(currentId)
      .set({
        ...chat,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });

    renderHistory();
  } catch (error) {
    console.error("Cloud save failed:", error);
    toast("Could not save chats to cloud.");
  }
}

function currentChat() {
  return chats.find(c => c.id === currentId);
}

function createChat() {
  const chat = {
    id: crypto.randomUUID(),
    title: "New conversation",
    messages: [],
    updated: Date.now()
  };

  chats.unshift(chat);
  currentId = chat.id;

  saveChats();
  renderMessages();
  closeSidebar();
  input.focus();
}

function renderHistory() {
  $("historyList").innerHTML = "";

  chats.forEach(chat => {
    const item = document.createElement("div");
    item.className = "history-item" + (chat.id === currentId ? " active" : "");
    item.innerHTML = `<span>◷</span><span>${escapeHTML(chat.title)}</span>`;

    item.onclick = () => {
      currentId = chat.id;
      renderHistory();
      renderMessages();
      closeSidebar();
    };

    $("historyList").append(item);
  });
}

function renderMessages() {
  const chat = currentChat();
  messagesEl.innerHTML = "";
  welcome.style.display = chat && chat.messages.length ? "none" : "block";

  if (!chat) return;

  chat.messages.forEach(m => addMessage(m.role, m.text, m.imageData));
  scrollBottom();
}

function addMessage(role, text, imageData = null) {
  const row = document.createElement("div");
  row.className = "message " + role;

  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "user" ? "Y" : "✳";

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  if (imageData) {
    const img = document.createElement("img");
    img.src = imageData;
    img.alt = "Uploaded image";
    bubble.append(img);
  }

  const content = document.createElement("div");
  content.className = "message-content";
  renderFormattedContent(content, text || "");

  bubble.append(content);
  row.append(avatar, bubble);
  messagesEl.append(row);

  scrollBottom();
  return content;
}

function scrollBottom() {
  const c = $("conversation");
  c.scrollTop = c.scrollHeight;
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2600);
}

function setImage(file) {
  if (!file) return;

  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    toast("Choose a JPG, PNG or WebP image.");
    return;
  }

  if (file.size > 4 * 1024 * 1024) {
    toast("Please choose an image under 4 MB.");
    return;
  }

  const reader = new FileReader();

  reader.onload = () => {
    selectedImage = {
      data: reader.result,
      mimeType: file.type,
      name: file.name
    };

    $("previewImg").src = reader.result;
    $("imageName").textContent = file.name;
    $("imagePreview").hidden = false;
  };

  reader.readAsDataURL(file);
}

function clearImage() {
  selectedImage = null;
  $("imageInput").value = "";
  $("imagePreview").hidden = true;
}

async function sendMessage(text) {
  if (busy) return;
  if (!currentUser) {
    toast("Please sign in first.");
    return;
  }

  text = text.trim();
  if (!text && !selectedImage) return;

  if (!currentChat()) createChat();

  const chat = currentChat();
  const image = selectedImage;

  const userMsg = {
    role: "user",
    text,
    imageData: image?.data || null
  };

  chat.messages.push(userMsg);

  if (chat.messages.length === 1) {
    chat.title = (text || "Image question").slice(0, 34);
  }

  chat.updated = Date.now();
  saveChats();

  welcome.style.display = "none";
  addMessage("user", text, image?.data || null);

  clearImage();
  input.value = "";
  resizeInput();

  const assistantContent = addMessage("assistant", "");
  assistantContent.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';

  busy = true;
  $("sendBtn").disabled = true;

  try {
    const payload = chat.messages.map((m, i) => ({
      role: m.role,
      text: m.text,
      image: (i === chat.messages.length - 1 && image) ? image : null
    }));

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: payload })
    });

    if (!response.ok) {
      let err = "Request failed.";
      try {
        err = (await response.json()).error || err;
      } catch {}
      throw new Error(err);
    }

    assistantContent.textContent = "";

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let answer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      answer += decoder.decode(value, { stream: true });
      assistantContent.textContent = answer;
      scrollBottom();
    }

    renderFormattedContent(assistantContent, answer);

    chat.messages.push({
      role: "assistant",
      text: answer
    });

    chat.updated = Date.now();
    await saveChats();

    if (!answer) {
      assistantContent.textContent = "I couldn't generate a response. Please try again.";
    }

  } catch (err) {
    assistantContent.textContent = "Sorry — " + err.message;
    toast(err.message);
  } finally {
    busy = false;
    $("sendBtn").disabled = false;
    input.focus();
  }
}

$("chatForm").addEventListener("submit", e => {
  e.preventDefault();
  sendMessage(input.value);
});

input.addEventListener("input", resizeInput);

input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("chatForm").requestSubmit();
  }
});

function resizeInput() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 130) + "px";
}

$("newChat").onclick = createChat;
$("topNewChat").onclick = createChat;
$("attachBtn").onclick = () => $("imageInput").click();
$("imageInput").onchange = e => setImage(e.target.files[0]);
$("removeImage").onclick = clearImage;

document.querySelectorAll(".suggestion").forEach(b => {
  b.onclick = () => {
    input.value = b.dataset.prompt;
    resizeInput();
    input.focus();
  };
});

function openSidebar() {
  $("sidebar").classList.add("open");
  $("scrim").classList.add("show");
}

function closeSidebar() {
  $("sidebar").classList.remove("open");
  $("scrim").classList.remove("show");
}

$("openSide").onclick = openSidebar;
$("closeSide").onclick = closeSidebar;
$("scrim").onclick = closeSidebar;

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("themeState").textContent = theme === "dark" ? "Dark" : "Light";
  localStorage.setItem("nova_theme", theme);
}

applyTheme(localStorage.getItem("nova_theme") || "dark");

$("themeToggle").onclick = () => {
  applyTheme(
    document.documentElement.dataset.theme === "dark" ? "light" : "dark"
  );
};

$("micBtn").onclick = () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    toast("Voice input isn't supported in this browser. Try Chrome.");
    return;
  }

  if (recognition) {
    recognition.stop();
    recognition = null;
    $("micBtn").textContent = "♩";
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = navigator.language || "en-US";
  recognition.interimResults = true;

  $("micBtn").textContent = "●";

  recognition.onresult = e => {
    let words = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      words += e.results[i][0].transcript;
    }

    input.value = words;
    resizeInput();
  };

  recognition.onerror = () => toast("Microphone unavailable. Check browser permission.");

  recognition.onend = () => {
    recognition = null;
    $("micBtn").textContent = "♩";
  };

  recognition.start();
};

const auth = firebase.auth();
const googleProvider = new firebase.auth.GoogleAuthProvider();

const accountBtn = $("accountBtn");
const accountPanel = $("accountPanel");

accountBtn.onclick = () => {
  accountPanel.hidden = !accountPanel.hidden;
};

auth.onAuthStateChanged(async user => {
  $("loginScreen").style.display = user ? "none" : "flex";

  if (!user) {
    currentUser = null;
    chats = [];
    currentId = null;
    renderHistory();
    renderMessages();
    return;
  }

  currentUser = user;

  $("accountName").textContent = user.displayName || "Google User";
  $("accountEmail").textContent = user.email || "";
  $("accountDetails").textContent = user.email || "";

  if (user.photoURL) {
    $("accountPhoto").src = user.photoURL;
    $("accountPhoto").style.display = "block";
    $("accountAvatar").style.display = "none";
  }

  try {
    const snapshot = await db.collection("users")
      .doc(user.uid)
      .collection("chats")
      .get();

    chats = snapshot.docs.map(doc => ({
      ...doc.data(),
      id: doc.id
    }));

    chats.sort((a, b) => (b.updated || 0) - (a.updated || 0));

    currentId = chats.length ? chats[0].id : null;

    if (!currentId) {
      createChat();
    } else {
      renderHistory();
      renderMessages();
    }

  } catch (error) {
    console.error("Chat loading failed:", error);
    alert("Could not load your cloud chats.");
  }
});

$("signOutBtn").onclick = async () => {
  try {
    await auth.signOut();
    $("accountPanel").hidden = true;
  } catch (error) {
    alert(error.message);
  }
};

$("googleLogin").onclick = async () => {
  try {
    $("loginError").textContent = "";
    await auth.signInWithPopup(googleProvider);
  } catch (error) {
    if (error.code === "auth/popup-closed-by-user") return;
    $("loginError").textContent = error.message;
  }
};
