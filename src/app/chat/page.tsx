"use client";
/* eslint-disable @next/next/no-img-element */

import { Alert } from "@/components/ui/Alert";
import React, { useState, useEffect, useRef, useCallback } from "react";
import Shell from "@/components/layout/Shell";
import { ContactActions, WhatsAppIcon } from "@/components/ui/ContactActions";
import { whatsappLink } from "@/lib/contact-links";
import { formatDateTime } from "@/lib/formatters";
import { compressImageFile } from "@/lib/image-compression";
import { uploadClientMedia } from "@/lib/upload-client";
import { useLanguage } from "@/lib/i18n";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import {
  MessageSquare,
  Users,
  User,
  Plus,
  Send,
  Search,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  Clock,
  X,
  Sparkles,
  RefreshCw,
  Hash,
  AlertCircle,
  HardHat,
  Building,
  Check,
  Image as ImageIcon,
  ChevronDown,
  Download,
  Eye,
  ArrowLeft,
  Pencil,
  Trash2,
  Play,
  Pause,
  Video,
  Mic,
  Paperclip,
  FileText,
  File as FileIcon,
  CheckCheck,
  Volume2,
} from "lucide-react";

interface Employee {
  id: string;
  name: string;
  email: string;
  role: string;
  phone?: string | null;
  jobTitle?: string | null;
  lastLoginAt?: string | null;
  isCurrentUser: boolean;
  existingConversationId?: string | null;
}

interface ConversationItem {
  id: string;
  type: "DIRECT" | "GROUP";
  name: string;
  description?: string | null;
  createdById: string;
  creator?: { id: string; name: string; role: string } | null;
  createdAt: string;
  updatedAt: string;
  otherUser?: { id: string; name: string; email: string; role: string; phone?: string | null } | null;
  participantsCount: number;
  participants: Array<{ id: string; name: string; email: string; role: string }>;
  latestMessage?: {
    id: string;
    content: string;
    imageUrl?: string | null;
  isEdited?: boolean;
  updatedAt?: string;
    createdAt: string;
    senderId: string;
    senderName: string;
  } | null;
  unreadCount: number;
}

interface MessageItem {
  id: string;
  conversationId: string;
  content: string;
  imageUrl?: string | null;
  isEdited?: boolean;
  updatedAt?: string;
  createdAt: string;
  senderId: string;
  isMine: boolean;
  isSending?: boolean;
  uploadFailed?: boolean;
  sender: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

// Safely fetch and parse JSON, never throwing SyntaxError on HTML (e.g. 500 error pages)
async function safeFetchJson(url: string, init?: RequestInit): Promise<any> {
  try {
    const res = await fetch(url, { cache: "no-store", ...init });
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      return await res.json();
    }
    return {
      success: false,
      error: { message: `Server error (${res.status} ${res.statusText || "Error"})` },
    };
  } catch (err: any) {
    return { success: false, error: { message: err?.message || "Network request failed" } };
  }
}

// Client-side image compression to base64 Data URL (used as resilient fallback if storage provider fails)
function compressImageToDataUrl(file: File, maxDimension = 1280, quality = 0.8): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (!result) return resolve("");

      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        try {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL("image/jpeg", quality));
            return;
          }
        } catch {
          // Fallback to original read result if canvas processing errors
        }
        resolve(result);
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

function VoiceNoteBubble({ url, isMine }: { url: string; isMine: boolean }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const updateTime = () => setCurrentTime(audio.currentTime);
    const updateDuration = () => {
      if (audio.duration && !isNaN(audio.duration) && audio.duration !== Infinity) {
        setDuration(audio.duration);
      }
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };
    audio.addEventListener("timeupdate", updateTime);
    audio.addEventListener("loadedmetadata", updateDuration);
    audio.addEventListener("ended", handleEnded);
    return () => {
      audio.removeEventListener("timeupdate", updateTime);
      audio.removeEventListener("loadedmetadata", updateDuration);
      audio.removeEventListener("ended", handleEnded);
    };
  }, []);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().then(() => setIsPlaying(true)).catch((err) => {
        console.warn("Audio play prevented:", err);
      });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const time = Number(e.target.value);
    audio.currentTime = time;
    setCurrentTime(time);
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs === Infinity || secs < 0) return "0:00";
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  return (
    <div className="flex items-center gap-2.5 py-1 px-1 min-w-[210px] sm:min-w-[250px]">
      <audio ref={audioRef} src={url} preload="metadata" />
      <button
        type="button"
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-xs transition transform active:scale-95 cursor-pointer ${
          isMine
            ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
            : "bg-emerald-600 text-white hover:bg-emerald-500"
        }`}
        title={isPlaying ? "Pause" : "Play voice note"}
      >
        {isPlaying ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <input
          type="range"
          min={0}
          max={duration || 100}
          value={currentTime}
          onChange={handleSeek}
          className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-emerald-500 ${
            isMine ? "bg-slate-700" : "bg-slate-200"
          }`}
        />
        <div className={`flex justify-between text-[10px] mt-1 font-mono ${isMine ? "text-slate-300" : "text-slate-500"}`}>
          <span>{formatTime(currentTime)}</span>
          <span>{duration > 0 ? formatTime(duration) : "Voice Note"}</span>
        </div>
      </div>
      <div className={`p-1.5 rounded-full shrink-0 ${isMine ? "bg-slate-800 text-emerald-400" : "bg-slate-100 text-emerald-600"}`}>
        <Mic className="w-3.5 h-3.5" />
      </div>
    </div>
  );
}

function DocumentBubble({ url, filename, isMine }: { url: string; filename?: string; isMine: boolean }) {
  const cleanName =
    filename && filename !== "[Document]" && !filename.startsWith("[Document: ")
      ? filename
      : filename?.startsWith("[Document: ")
      ? filename.replace(/^\[Document:\s*/, "").replace(/\]$/, "")
      : url.split("/").pop()?.split("?")[0] || "Document.pdf";

  const isPdf = /\.pdf($|\?)/i.test(url) || /\.pdf$/i.test(cleanName);

  return (
    <div
      onClick={() => window.open(url, "_blank")}
      className={`flex items-center gap-3 p-2.5 rounded-xl border transition cursor-pointer group ${
        isMine
          ? "bg-slate-800/90 hover:bg-slate-800 border-slate-700 text-white"
          : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900"
      }`}
    >
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
          isPdf
            ? "bg-rose-500/20 text-rose-500 border border-rose-500/30"
            : "bg-amber-500/20 text-amber-500 border border-amber-500/30"
        }`}
      >
        {isPdf ? <FileText className="w-5 h-5" /> : <FileIcon className="w-5 h-5" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-xs font-bold truncate group-hover:underline">{cleanName}</div>
        <div className={`text-[10px] flex items-center gap-1.5 mt-0.5 ${isMine ? "text-slate-300" : "text-slate-500"}`}>
          <span className="font-mono uppercase font-bold text-[9px] px-1 py-0.2 rounded bg-black/20">
            {isPdf ? "PDF" : cleanName.split(".").pop()?.toUpperCase() || "FILE"}
          </span>
          <span>Click to view &bull; Open</span>
        </div>
      </div>
      <a
        href={url}
        download={cleanName}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className={`p-2 rounded-lg transition shrink-0 ${
          isMine
            ? "text-slate-300 hover:text-white hover:bg-slate-700"
            : "text-slate-600 hover:text-slate-950 hover:bg-slate-200"
        }`}
        title="Download file"
      >
        <Download className="w-4 h-4" />
      </a>
    </div>
  );
}

export default function ChatPage() {
  const { t } = useLanguage();

  const { refreshUser } = useAppSession();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeConversation, setActiveConversation] = useState<any | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [messageInput, setMessageInput] = useState("");

  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"conversations" | "employees">("conversations");

  // Create Group Modal (Super Admin only)
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);

  // Voice Note Recording State (WhatsApp-style live recording)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [showAudioFallbackModal, setShowAudioFallbackModal] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const isScrolledUpRef = useRef<boolean>(false);
  const prevMessagesCountRef = useRef<number>(0);
  const prevActiveConvIdRef = useRef<string | null>(null);
  const activeConvIdRef = useRef<string | null>(null);

  const handleSelectConversation = useCallback((convId: string) => {
    setActiveConversationId(convId);
    activeConvIdRef.current = convId;
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
    );
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("refreshNotifications"));
    }
  }, []);

  const isSuperAdmin = currentUser?.role === "SUPER_ADMIN";

  // Editing & Deleting Messages State
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [updatingMessage, setUpdatingMessage] = useState(false);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
  const [confirmDeleteMessageId, setConfirmDeleteMessageId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleStartEdit = (message: MessageItem) => {
    setEditingMessageId(message.id);
    setEditingContent(message.content === "[Photo]" ? "" : message.content);
    setActionError(null);
  };

  const handleCancelEdit = () => {
    setEditingMessageId(null);
    setEditingContent("");
    setActionError(null);
  };

  const handleSaveEdit = async (messageId: string) => {
    if (!activeConversationId) return;
    const trimmed = editingContent.trim();
    if (!trimmed) {
      setActionError("Message content cannot be empty");
      return;
    }

    setUpdatingMessage(true);
    setActionError(null);

    try {
      const res = await safeFetchJson(
        `/api/chat/conversations/${activeConversationId}/messages`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messageId,
            content: trimmed,
          }),
        }
      );

      if (res && res.success && res.data?.message) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  content: res.data.message.content,
                  isEdited: true,
                  updatedAt: res.data.message.updatedAt,
                }
              : m
          )
        );
        setEditingMessageId(null);
        setEditingContent("");

        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversationId && c.latestMessage?.id === messageId
              ? {
                  ...c,
                  latestMessage: {
                    ...c.latestMessage,
                    content: trimmed,
                  },
                }
              : c
          )
        );
      } else {
        setActionError(res?.error?.message || "Failed to update message");
      }
    } catch {
      setActionError("Network error while updating message");
    } finally {
      setUpdatingMessage(false);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!activeConversationId) return;
    setDeletingMessageId(messageId);
    setActionError(null);

    try {
      const res = await safeFetchJson(
        `/api/chat/conversations/${activeConversationId}/messages?messageId=${encodeURIComponent(messageId)}`,
        {
          method: "DELETE",
        }
      );

      if (res && res.success) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
        setConfirmDeleteMessageId(null);

        setConversations((prev) =>
          prev.map((c) => {
            if (c.id === activeConversationId && c.latestMessage?.id === messageId) {
              const remaining = messages.filter((m) => m.id !== messageId);
              const nextLatest = remaining[remaining.length - 1];
              return {
                ...c,
                latestMessage: nextLatest
                  ? {
                      id: nextLatest.id,
                      content: nextLatest.content,
                      imageUrl: nextLatest.imageUrl,
                      createdAt: nextLatest.createdAt,
                      senderId: nextLatest.senderId,
                      senderName: nextLatest.sender?.name || "User",
                    }
                  : null,
              };
            }
            return c;
          })
        );
      } else {
        setActionError(res?.error?.message || "Failed to delete message");
      }
    } catch {
      setActionError("Network error while deleting message");
    } finally {
      setDeletingMessageId(null);
    }
  };

  // Dedicated container scroll-to-bottom (does NOT scroll whole page window)
  const scrollToBottom = useCallback((smooth = true) => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
      setShowScrollBottomBtn(false);
      isScrolledUpRef.current = false;
    }
  }, []);

  // Monitor scroll in messages window to detect if user is reading older messages
  const handleScroll = useCallback(() => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    const distanceFromBottom = scrollHeight - (scrollTop + clientHeight);
    const scrolledUp = distanceFromBottom > 90;
    isScrolledUpRef.current = scrolledUp;
    setShowScrollBottomBtn(scrolledUp);
  }, []);

  // Direct WhatsApp-style Instant Media Sender (Photos, Videos, PDFs, Voice Notes)
  const sendSelectedFiles = async (rawFiles: FileList | File[], caption = "") => {
    if (!activeConversationId) {
      setActionError("Please select a conversation first.");
      return;
    }
    const fileArray = Array.from(rawFiles || []);
    if (fileArray.length === 0) return;

    const convId = activeConversationId;
    setActionError(null);
    setShowAttachMenu(false);

    // Prepare optimistic items for every file so all of them appear in chat immediately
    const optimisticBatch = fileArray.map((rawFile, i) => {
      const isVideo = rawFile.type.startsWith("video/") || /\.(mp4|mov|webm|3gp|avi|mkv)$/i.test(rawFile.name);
      const isAudio = rawFile.type.startsWith("audio/") || /\.(weba|ogg|oga|mp3|m4a|wav|aac)$/i.test(rawFile.name);
      const isImage = rawFile.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(rawFile.name);

      let type: "image" | "video" | "audio" | "document" = "document";
      if (isImage) type = "image";
      else if (isVideo) type = "video";
      else if (isAudio) type = "audio";
      else type = "document";

      let previewUrl = "";
      try {
        previewUrl = URL.createObjectURL(rawFile);
      } catch (err) {
        console.warn("Could not create object URL for file:", rawFile.name, err);
      }

      const defaultPlaceholder =
        type === "video"
          ? "[Video]"
          : type === "audio"
          ? "[Voice Note]"
          : type === "document"
          ? `[Document: ${rawFile.name}]`
          : "[Photo]";

      const msgContent = i === 0 && caption ? caption : defaultPlaceholder;
      const tempId = `temp_file_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`;

      const optimisticMsg: MessageItem = {
        id: tempId,
        conversationId: convId,
        content: msgContent,
        imageUrl: previewUrl,
        senderId: currentUser?.id || "me",
        sender: {
          id: currentUser?.id || "me",
          name: currentUser?.name || "You",
          role: currentUser?.role || "USER",
          email: "",
        },
        createdAt: new Date().toISOString(),
        isMine: true,
        isSending: true,
      };

      return { rawFile, type, previewUrl, msgContent, tempId, optimisticMsg };
    });

    // Instantly appear in the chat stream!
    setMessages((prev) => [...prev, ...optimisticBatch.map((item) => item.optimisticMsg)]);
    setTimeout(() => scrollToBottom(true), 50);

    // Upload each file asynchronously in the background
    for (const item of optimisticBatch) {
      const { rawFile, type, previewUrl, msgContent, tempId } = item;
      (async () => {
        try {
          let processedFile = rawFile;

          // For images: quick background compression if large, with a 2.5-second timeout guard
          if (type === "image" && rawFile.size > 2 * 1024 * 1024 && rawFile.size < 40 * 1024 * 1024) {
            try {
              processedFile = await Promise.race([
                compressImageFile(rawFile, { preset: "photo" }),
                new Promise<File>((_, reject) => setTimeout(() => reject(new Error("Compression timeout")), 2500)),
              ]);
            } catch {
              processedFile = rawFile;
            }
          }

          const category =
            type === "video"
              ? "VIDEO"
              : type === "audio"
              ? "VOICE_NOTE"
              : type === "document"
              ? "DOCUMENT"
              : "PHOTO";

          let uploadedUrl: string | null = null;
          try {
            const uploadRes = await uploadClientMedia(processedFile, {
              entityType: "CHAT",
              entityId: convId,
              category,
              createAttachment: true,
            });
            if (uploadRes?.url) uploadedUrl = uploadRes.url;
          } catch (uploadErr) {
            console.warn("Storage upload error, attempting data URL fallback:", uploadErr);
          }

          // Fallback to data URL for images (< 3MB) if storage upload failed
          if (!uploadedUrl && type === "image" && processedFile.size < 3 * 1024 * 1024) {
            try {
              uploadedUrl = await compressImageToDataUrl(processedFile, 1200, 0.8);
            } catch {}
          }

          if (!uploadedUrl) {
            throw new Error(`Failed to upload ${rawFile.name}. Please check connection.`);
          }

          const json = await safeFetchJson(`/api/chat/conversations/${convId}/messages`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              content: msgContent,
              imageUrl: uploadedUrl,
            }),
          });

          if (json.success && json.data?.message) {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempId ? { ...json.data.message, isMine: true } : m))
            );
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            safeFetchJson("/api/chat/conversations").then((r) => {
              if (r.success) setConversations(r.data.conversations || []);
            });
          } else {
            throw new Error(json?.error?.message || `Failed to post message for ${rawFile.name}`);
          }
        } catch (err: any) {
          console.error(`Error sending ${rawFile.name}:`, err);
          setActionError(err.message || `Failed to send ${rawFile.name}`);
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? { ...m, isSending: false, uploadFailed: true } : m))
          );
        }
      })();
    }
  };

  // When files are picked via native file dialog, immediately send and share them to the chat
  const handleFilesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    // Reset input value so user can re-select the same file later if desired
    e.target.value = "";

    const caption = messageInput.trim();
    setMessageInput("");
    await sendSelectedFiles(files, caption);
  };

  // Clipboard paste support (e.g. Ctrl+V screenshots directly into chat)
  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items || items.length === 0) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === "file") {
        const file = items[i].getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      const caption = messageInput.trim();
      setMessageInput("");
      sendSelectedFiles(pastedFiles, caption);
    }
  };

  // Voice Note Recording (WhatsApp style)
  const startVoiceRecording = async () => {
    setShowAttachMenu(false);
    try {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setActionError("Voice recording is not supported in this browser.");
        return;
      }

      // Check if browser site permission is granted
      let hasBrowserPermission = false;
      try {
        if (typeof navigator !== "undefined" && (navigator as any).permissions?.query) {
          const perm = await (navigator as any).permissions.query({ name: "microphone" });
          if (perm && perm.state === "granted") {
            hasBrowserPermission = true;
          }
        }
      } catch {}

      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (firstErr: any) {
        // Fallback: If default audio: true fails with NotFoundError, check if enumerateDevices lists any available audio input device
        if (typeof navigator !== "undefined" && navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
          const audioInputs = devices.filter((d) => d.kind === "audioinput");
          for (const dev of audioInputs) {
            if (dev.deviceId) {
              try {
                stream = await navigator.mediaDevices.getUserMedia({
                  audio: { deviceId: { exact: dev.deviceId } },
                });
                if (stream) break;
              } catch {}
            }
          }
        }
        if (!stream) {
          firstErr.__hasBrowserPermission = hasBrowserPermission;
          throw firstErr;
        }
      }

      audioChunksRef.current = [];

      let mimeType = "audio/webm";
      if (typeof MediaRecorder !== "undefined") {
        if (MediaRecorder.isTypeSupported("audio/webm")) {
          mimeType = "audio/webm";
        } else if (MediaRecorder.isTypeSupported("audio/ogg")) {
          mimeType = "audio/ogg";
        } else if (MediaRecorder.isTypeSupported("audio/mp4")) {
          mimeType = "audio/mp4";
        } else {
          mimeType = "";
        }
      }

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      setActionError(null);

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error("Microphone access error:", err);
      const errName = err?.name || "";
      const errMsg = (err?.message || "").toLowerCase();
      const hasPerm = Boolean(err?.__hasBrowserPermission);

      if (
        errName === "NotFoundError" ||
        errName === "DevicesNotFoundError" ||
        errMsg.includes("device not found") ||
        errMsg.includes("not found")
      ) {
        if (hasPerm) {
          setActionError(
            "Browser permission is ON, but Windows reports no active microphone or headset plugged into this computer."
          );
        } else {
          setActionError(
            "No microphone hardware detected on this computer. Please connect a headset/microphone, or upload an audio file."
          );
        }
        setShowAudioFallbackModal(true);
      } else if (
        errName === "NotAllowedError" ||
        errName === "PermissionDeniedError" ||
        errMsg.includes("denied") ||
        errMsg.includes("not allowed")
      ) {
        setActionError("Microphone permission was denied. Please allow microphone access in your browser site settings.");
      } else if (errName === "SecurityError" || errMsg.includes("permissions policy")) {
        setActionError("Microphone access is restricted by browser security policy.");
      } else if (errName === "NotReadableError" || errName === "TrackStartError" || errMsg.includes("in use")) {
        setActionError("Microphone is currently in use by another application or cannot be accessed.");
      } else {
        setActionError("Microphone access error. Please check your browser audio device settings.");
      }
    }
  };

  const cancelVoiceRecording = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
        mediaRecorderRef.current.stream?.getTracks().forEach((track) => track.stop());
      } catch {}
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const stopAndSendVoiceRecording = async () => {
    if (!mediaRecorderRef.current || !activeConversationId) return;
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);

    const recorder = mediaRecorderRef.current;
    const finalSeconds = recordingSeconds;
    const convId = activeConversationId;

    recorder.onstop = async () => {
      recorder.stream?.getTracks().forEach((track) => track.stop());
      const rawMime = recorder.mimeType || "audio/webm";
      // Normalize MIME type by stripping codecs (e.g. 'audio/webm;codecs=opus' -> 'audio/webm')
      const cleanMime = rawMime.split(";")[0].trim().toLowerCase() || "audio/webm";
      const audioBlob = new Blob(audioChunksRef.current, { type: cleanMime });
      audioChunksRef.current = [];
      setIsRecording(false);
      setRecordingSeconds(0);

      if (audioBlob.size < 100) {
        setActionError("Voice recording was too short.");
        return;
      }

      const ext = cleanMime.includes("ogg") ? ".oga" : cleanMime.includes("mp4") ? ".m4a" : ".weba";
      const fileName = `voice_note_${Date.now()}${ext}`;
      let voiceFile: File | Blob = audioBlob;
      try {
        if (typeof window !== "undefined" && typeof window.File === "function") {
          voiceFile = new window.File([audioBlob], fileName, { type: cleanMime });
        }
      } catch {
        try {
          (audioBlob as any).name = fileName;
          (audioBlob as any).lastModified = Date.now();
        } catch {}
        voiceFile = audioBlob;
      }

      const localBlobUrl = URL.createObjectURL(audioBlob);
      const tempId = `temp_voice_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const optimisticMsg: MessageItem = {
        id: tempId,
        conversationId: convId,
        content: `[Voice Note] (${finalSeconds}s)`,
        imageUrl: localBlobUrl,
        senderId: currentUser?.id || "me",
        sender: {
          id: currentUser?.id || "me",
          name: currentUser?.name || "You",
          role: currentUser?.role || "USER",
          email: "",
        },
        createdAt: new Date().toISOString(),
        isMine: true,
        isSending: true,
      };

      setMessages((prev) => [...prev, optimisticMsg]);
      setTimeout(() => scrollToBottom(true), 50);

      try {
        const uploadRes = await uploadClientMedia(voiceFile, {
          entityType: "CHAT",
          entityId: convId,
          category: "VOICE_NOTE",
          createAttachment: true,
        });

        if (!uploadRes?.url) throw new Error("Failed to upload voice note.");

        const json = await safeFetchJson(`/api/chat/conversations/${convId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: `[Voice Note] (${finalSeconds}s)`,
            imageUrl: uploadRes.url,
          }),
        });

        if (json.success && json.data?.message) {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? { ...json.data.message, isMine: true } : m))
          );
          URL.revokeObjectURL(localBlobUrl);
          safeFetchJson("/api/chat/conversations").then((r) => {
            if (r.success) setConversations(r.data.conversations || []);
          });
        } else {
          throw new Error(json?.error?.message || "Failed to post voice note message");
        }
      } catch (err: any) {
        console.error("Voice note send error:", err);
        setActionError(err.message || "Failed to send voice note.");
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, isSending: false, uploadFailed: true } : m))
        );
      }
    };

    try {
      recorder.stop();
    } catch {
      cancelVoiceRecording();
    }
  };

  // Load User, Conversations, and Employees
  const loadChatData = useCallback(async () => {
    try {
      const [userRes, convRes, empRes] = await Promise.all([
        refreshUser().then((user) => ({ success: Boolean(user), data: { user } })),
        safeFetchJson("/api/chat/conversations"),
        safeFetchJson("/api/chat/employees"),
      ]);

      if (userRes.success && userRes.data) {
        setCurrentUser(userRes.data.user);
      }
      if (convRes.success && convRes.data) {
        const currentActive = activeConvIdRef.current;
        setConversations(
          (convRes.data.conversations || []).map((c: ConversationItem) => ({
            ...c,
            unreadCount: c.id === currentActive ? 0 : (c.unreadCount || 0),
          }))
        );
      }
      if (empRes.success && empRes.data) {
        setEmployees(empRes.data.employees || []);
      }
    } catch (err) {
      console.error("Failed to load chat references:", err);
    } finally {
      setLoading(false);
    }
  }, [refreshUser]);

  useEffect(() => {
    loadChatData();
  }, [loadChatData]);

  // Deep link from anywhere in the CMS: /chat?with=<userId> opens that person's chat.
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkHandledRef.current || loading || typeof window === "undefined") return;
    const target = new URLSearchParams(window.location.search).get("with");
    if (!target) return;
    deepLinkHandledRef.current = true;
    window.history.replaceState(null, "", "/chat");
    handleStartDirectChat(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // Load Messages for Active Conversation
  const loadMessages = useCallback(async (convId: string, background = false) => {
    if (!background) setMessagesLoading(true);
    try {
      const json = await safeFetchJson(`/api/chat/conversations/${convId}/messages`);
      if (json.success && json.data) {
        setMessages((prev) => {
          const incoming: MessageItem[] = json.data.messages || [];
          if (
            prev.length === incoming.length &&
            prev[prev.length - 1]?.id === incoming[incoming.length - 1]?.id
          ) {
            return prev;
          }
          return incoming;
        });
        setActiveConversation(json.data.conversation || null);

        // Immediately ensure unreadCount is 0 for this viewed conversation in sidebar
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id === convId) {
              const msgList = json.data.messages || [];
              const latest = msgList.length > 0 ? msgList[msgList.length - 1] : undefined;
              return {
                ...c,
                unreadCount: 0,
                ...(latest
                  ? {
                      latestMessage: {
                        id: latest.id,
                        content: latest.content,
                        imageUrl: latest.imageUrl,
                        isEdited: latest.isEdited,
                        updatedAt: latest.updatedAt,
                        createdAt: latest.createdAt,
                        senderId: latest.senderId,
                        senderName: latest.sender?.name || "User",
                      },
                    }
                  : {}),
              };
            }
            return c;
          })
        );

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("refreshNotifications"));
        }
      }
    } catch (err) {
      console.error("Failed to load messages:", err);
    } finally {
      if (!background) setMessagesLoading(false);
    }
  }, []);

  // Set active conversation, synchronize ref, clear unreadCount, and fetch its messages
  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
    if (activeConversationId) {
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConversationId ? { ...c, unreadCount: 0 } : c))
      );
      loadMessages(activeConversationId);
    }
  }, [activeConversationId, loadMessages]);

  // Smart auto-scroll: only scrolls to bottom if conversation changed or user is at bottom
  useEffect(() => {
    if (messages.length === 0) return;

    const isDifferentConv = prevActiveConvIdRef.current !== activeConversationId;
    const hasNewMessages = messages.length > prevMessagesCountRef.current;

    prevMessagesCountRef.current = messages.length;
    prevActiveConvIdRef.current = activeConversationId;

    if (isDifferentConv) {
      setTimeout(() => scrollToBottom(false), 50);
    } else if (hasNewMessages && !isScrolledUpRef.current) {
      setTimeout(() => scrollToBottom(true), 50);
    }
  }, [messages, activeConversationId, scrollToBottom]);

  // Auto-poll messages every 3 seconds for active conversation + focus/live refresh
  useEffect(() => {
    if (!activeConversationId) return;
    const poll = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      loadMessages(activeConversationId, true);
    };
    const interval = setInterval(poll, 3000);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [activeConversationId, loadMessages]);

  // Auto-poll conversations list every 5 seconds to keep previews and unread badges updated
  useEffect(() => {
    const pollConversations = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const convRes = await safeFetchJson("/api/chat/conversations");
        if (convRes.success && convRes.data?.conversations) {
          const currentActive = activeConvIdRef.current;
          setConversations(
            (convRes.data.conversations || []).map((c: ConversationItem) => ({
              ...c,
              unreadCount: c.id === currentActive ? 0 : (c.unreadCount || 0),
            }))
          );
        }
      } catch {
        // Silently ignore background polling errors
      }
    };
    const interval = setInterval(pollConversations, 5000);
    window.addEventListener("focus", pollConversations);
    window.addEventListener("liveDataChanged", pollConversations);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", pollConversations);
      window.removeEventListener("liveDataChanged", pollConversations);
    };
  }, []);

  // Start or open a direct 1-to-1 conversation with an employee
  const handleStartDirectChat = async (targetUserId: string) => {
    try {
      const json = await safeFetchJson("/api/chat/conversations/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId }),
      });
      if (json.success && json.data?.conversation) {
        const convId = json.data.conversation.id;
        handleSelectConversation(convId);
        setActiveTab("conversations");
        await loadChatData();
      } else {
        setActionError(json.error?.message || "Failed to start direct conversation");
      }
    } catch (err) {
      console.error("Error starting direct chat:", err);
      setActionError("Network error starting direct chat");
    }
  };

  // Send a text message with optimistic instant delivery
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeConversationId || sending) return;

    const content = messageInput.trim();
    if (!content) return;

    const convId = activeConversationId;
    setMessageInput("");
    setSending(true);
    setActionError(null);

    const tempId = `temp_txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMsg: MessageItem = {
      id: tempId,
      conversationId: convId,
      content,
      senderId: currentUser?.id || "me",
      sender: {
        id: currentUser?.id || "me",
        name: currentUser?.name || "You",
        role: currentUser?.role || "USER",
        email: "",
      },
      createdAt: new Date().toISOString(),
      isMine: true,
      isSending: true,
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setTimeout(() => scrollToBottom(true), 50);

    try {
      const json = await safeFetchJson(`/api/chat/conversations/${convId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });

      if (json.success && json.data?.message) {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...json.data.message, isMine: true } : m))
        );
        safeFetchJson("/api/chat/conversations").then((r) => {
          if (r.success) setConversations(r.data.conversations || []);
        });
      } else {
        throw new Error(json?.error?.message || "Failed to send message");
      }
    } catch (err: any) {
      console.error("Error sending message:", err);
      setActionError(err.message || "Failed to send message. Please try again.");
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, isSending: false, uploadFailed: true } : m))
      );
    } finally {
      setSending(false);
    }
  };

  // Create a new group (Super Admin only)
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      setGroupError("Only Super Admin can create chat groups.");
      return;
    }
    if (!groupName.trim()) {
      setGroupError("Please enter a group name.");
      return;
    }
    if (selectedMemberIds.length === 0) {
      setGroupError("Please select at least one employee to add to the group.");
      return;
    }

    setCreatingGroup(true);
    setGroupError(null);

    try {
      const json = await safeFetchJson("/api/chat/conversations/group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: groupName.trim(),
          description: groupDescription.trim() || undefined,
          memberIds: selectedMemberIds,
        }),
      });

      if (json.success) {
        setShowCreateGroupModal(false);
        setGroupName("");
        setGroupDescription("");
        setSelectedMemberIds([]);
        await loadChatData();
        if (json.data?.group?.id) {
          handleSelectConversation(json.data.group.id);
        }
      } else {
        setGroupError(json.error?.message || "Failed to create group.");
      }
    } catch (err: any) {
      setGroupError(err.message || "Network error creating group.");
    } finally {
      setCreatingGroup(false);
    }
  };

  // Toggle member selection for group creation
  const toggleMemberSelection = (userId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const selectAllEmployees = () => {
    const allIds = employees.filter((e) => !e.isCurrentUser).map((e) => e.id);
    setSelectedMemberIds(allIds);
  };

  const clearAllEmployees = () => {
    setSelectedMemberIds([]);
  };

  useEffect(() => {
    const anyModal = showCreateGroupModal || Boolean(fullscreenImage) || Boolean(confirmDeleteMessageId) || showAudioFallbackModal;
    if (!anyModal) return;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowCreateGroupModal(false);
        setFullscreenImage(null);
        setConfirmDeleteMessageId(null);
        setShowAudioFallbackModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showCreateGroupModal, fullscreenImage, confirmDeleteMessageId, showAudioFallbackModal]);

  const filteredConversations = conversations.filter((c) => {
    const q = search.toLowerCase();
    const cName = c.name || c.otherUser?.name || "";
    if (c.type === "GROUP") {
      return cName.toLowerCase().includes(q);
    }
    return (
      cName.toLowerCase().includes(q) ||
      Boolean(c.otherUser && c.otherUser.role?.toLowerCase().includes(q))
    );
  });

  const directConversations = filteredConversations.filter((c) => c.type === "DIRECT");
  const groupConversations = filteredConversations.filter((c) => c.type === "GROUP");

  const filteredEmployees = employees.filter((e) => {
    const q = search.toLowerCase();
    return (
      !e.isCurrentUser &&
      (e.name.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q))
    );
  });

  return (
    <Shell>
      <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3.5 h-full">
        {/* Top Header (hidden on mobile during active chat so the conversation fills the viewport) */}
        <div
          className={`${
            activeConversationId ? "hidden md:flex" : "flex"
          } shrink-0 flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center font-bold shadow-xs shrink-0">
              <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate">
                  {t("chat.title", "Team Messages & Employee Chat")}
                </h1>
                {isSuperAdmin && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black uppercase flex items-center gap-1 shrink-0">
                    <ShieldAlert className="w-3 h-3" />
                    <span>Super Admin</span>
                  </span>
                )}
              </div>
              <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
                {t(
                  "chat.subtitle",
                  "Direct 1-on-1 employee communication. Groups are created exclusively by Super Admin upon request."
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-stretch sm:self-auto">
            {/* Super Admin Group Creation Button */}
            {isSuperAdmin ? (
              <button
                onClick={() => {
                  setGroupError(null);
                  setSelectedMemberIds([]);
                  setShowCreateGroupModal(true);
                }}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs whitespace-nowrap shadow-sm transition transform active:scale-98 flex-1 sm:flex-none"
                title="Super Admin Privilege: Create a custom team chat group"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{t("chat.newGroup", "Create Group (Super Admin)")}</span>
              </button>
            ) : (
              <div className="text-[11px] text-slate-400 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg flex items-center gap-1 flex-1 sm:flex-none justify-center">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>1-on-1 Direct Chats Only</span>
              </div>
            )}

            <button
              onClick={() => loadChatData()}
              className="p-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl transition shrink-0"
              title="Refresh messages"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Chat Interface */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex-1 min-h-0 flex flex-col md:grid md:grid-cols-12 md:grid-rows-[minmax(0,1fr)]">
          {/* Left Column: Conversations & Employees Directory (4 cols on desktop) */}
          <div
            className={`border-r border-slate-200 flex-col flex-1 md:flex-none h-full min-h-0 min-w-0 bg-slate-50/50 overflow-hidden ${
              activeConversationId ? "hidden md:flex md:col-span-4" : "flex md:col-span-4"
            }`}
          >
            {/* Search & Switch Tabs */}
            <div className="p-3 border-b border-slate-200 bg-white space-y-2 shrink-0">
              <div className="relative">
                <input
                  type="text"
                  placeholder={
                    activeTab === "conversations"
                      ? "Search chats..."
                      : "Search staff by name or role..."
                  }
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none bg-slate-50"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              </div>

              {/* Navigation Tabs */}
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg text-xs font-bold text-slate-600">
                <button
                  type="button"
                  onClick={() => setActiveTab("conversations")}
                  className={`py-1.5 rounded-md transition ${
                    activeTab === "conversations"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "hover:text-slate-900"
                  }`}
                >
                  {t("chat.directChats", "Active Chats")} ({conversations.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("employees")}
                  className={`py-1.5 rounded-md transition flex items-center justify-center gap-1 ${
                    activeTab === "employees"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "hover:text-slate-900"
                  }`}
                >
                  <Users className="w-3 h-3 text-amber-500" />
                  <span>{t("chat.allEmployees", "All Staff")} ({Math.max(0, employees.filter((e) => !e.isCurrentUser).length)})</span>
                </button>
              </div>
            </div>

            {/* List Content */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain divide-y divide-slate-100">
              {loading ? (
                <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                  <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
                  <span>Loading conversations...</span>
                </div>
              ) : activeTab === "conversations" ? (
                /* ACTIVE CONVERSATIONS TAB */
                <div className="space-y-3 p-2">
                  {/* Direct Chats Sub-section */}
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 py-1 flex items-center justify-between">
                      <span>1-on-1 Employee Chats</span>
                      <span className="font-mono">{directConversations.length}</span>
                    </div>

                    {directConversations.length === 0 ? (
                      <div className="p-4 text-center text-slate-400 text-xs bg-white rounded-xl border border-slate-100 mt-1">
                        No active chats yet. Switch to &ldquo;All Staff&rdquo; to message any team member.
                      </div>
                    ) : (
                      <div className="space-y-1 mt-1">
                        {directConversations.map((c) => {
                          const isActive = activeConversationId === c.id;
                          const displayName = c.name || c.otherUser?.name || "Direct Chat";
                          return (
                            <button
                              key={c.id}
                              onClick={() => handleSelectConversation(c.id)}
                              className={`w-full text-left p-2.5 rounded-xl transition flex items-start gap-2.5 ${
                                isActive
                                  ? "bg-amber-500/15 border border-amber-400/50 text-slate-950 shadow-2xs"
                                  : "hover:bg-white border border-transparent text-slate-800"
                              }`}
                            >
                              <div className="w-9 h-9 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                                {(displayName || "DC").slice(0, 2).toUpperCase()}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-xs truncate text-slate-900">
                                    {displayName}
                                  </span>
                                  {c.latestMessage && (
                                    <span className="text-[10px] text-slate-400 whitespace-nowrap ml-1 font-mono" suppressHydrationWarning>
                                      {new Date(c.latestMessage.createdAt).toLocaleTimeString([], {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  {c.otherUser?.role && (
                                    <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-slate-200 text-slate-700 font-semibold">
                                      {c.otherUser.role}
                                    </span>
                                  )}
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {c.latestMessage?.content || "Click to start chatting..."}
                                  </p>
                                </div>
                              </div>
                              {!isActive && c.unreadCount > 0 && (
                                <span className="w-4 h-4 rounded-full bg-amber-500 text-slate-950 font-black text-[10px] flex items-center justify-center shrink-0">
                                  {c.unreadCount}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Groups Sub-section (Only visible if groups exist or super admin) */}
                  {(groupConversations.length > 0 || isSuperAdmin) && (
                    <div className="pt-2 border-t border-slate-200">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 py-1 flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          <span>Super Admin Custom Groups</span>
                        </span>
                        <span className="font-mono">{groupConversations.length}</span>
                      </div>

                      {groupConversations.length === 0 ? (
                        <div className="p-3 bg-white rounded-xl border border-slate-200 text-[11px] text-slate-500 text-center mt-1">
                          No group chats yet. Super Admin can click &ldquo;Create Group&rdquo; above when needed.
                        </div>
                      ) : (
                        <div className="space-y-1 mt-1">
                          {groupConversations.map((g) => {
                            const isActive = activeConversationId === g.id;
                            return (
                              <button
                                key={g.id}
                                onClick={() => handleSelectConversation(g.id)}
                                className={`w-full text-left p-2.5 rounded-xl transition flex items-start gap-2.5 ${
                                  isActive
                                    ? "bg-slate-900 text-white shadow-2xs"
                                    : "hover:bg-white border border-transparent text-slate-800"
                                }`}
                              >
                                <div
                                  className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                                    isActive ? "bg-amber-400 text-slate-950" : "bg-slate-200 text-slate-800"
                                  }`}
                                >
                                  <Users className="w-4 h-4" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between">
                                    <span
                                      className={`font-bold text-xs truncate ${
                                        isActive ? "text-white" : "text-slate-900"
                                      }`}
                                    >
                                      {g.name || "Group Chat"}
                                    </span>
                                    <span
                                      className={`text-[10px] font-mono px-1 py-0.2 rounded ${
                                        isActive ? "bg-slate-800 text-amber-300" : "bg-slate-200 text-slate-600"
                                      }`}
                                    >
                                      {g.participantsCount} members
                                    </span>
                                  </div>
                                  <p
                                    className={`text-[11px] truncate mt-0.5 ${
                                      isActive ? "text-slate-300" : "text-slate-500"
                                    }`}
                                  >
                                    {g.latestMessage?.content || g.description || "Group channel"}
                                  </p>
                                </div>
                                {!isActive && g.unreadCount > 0 && (
                                  <span className="w-4 h-4 rounded-full bg-amber-500 text-slate-950 font-black text-[10px] flex items-center justify-center shrink-0">
                                    {g.unreadCount}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* ALL EMPLOYEES DIRECTORY TAB */
                <div className="p-2 space-y-1.5">
                  <div className="p-2 bg-amber-50 rounded-lg border border-amber-200 text-[11px] text-amber-900">
                    💡 Click on any employee to instantly start or resume a private 1-on-1 direct chat.
                  </div>

                  {filteredEmployees.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-100">
                      {search ? `No staff match "${search}".` : "No other staff accounts added yet."}
                    </div>
                  ) : (
                    filteredEmployees.map((emp) => (
                    <div
                      key={emp.id}
                      className="p-2.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center font-bold text-xs shrink-0">
                          {(emp.name || "User").slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-slate-900 truncate">{emp.name || "Unnamed Employee"}</div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                            <span className="font-mono bg-slate-100 text-slate-700 px-1 py-0.2 rounded font-semibold">
                              {emp.role ? emp.role.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c: string) => c.toUpperCase()) : "Staff"}
                            </span>
                            <span className="truncate">{emp.email}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {whatsappLink(emp.phone) && (
                          <a
                            href={whatsappLink(emp.phone, `Namaste ${emp.name},`) || undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-500 hover:text-white transition"
                            title={`WhatsApp ${emp.name}`}
                            aria-label={`WhatsApp ${emp.name}`}
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          onClick={() => handleStartDirectChat(emp.id)}
                          className="p-1.5 sm:px-2.5 sm:py-1.5 bg-gradient-brand text-slate-950 font-bold rounded-lg text-xs transition shrink-0 flex items-center gap-1 hover:brightness-110"
                          title={`Chat with ${emp.name || "Employee"}`} aria-label={`Chat with ${emp.name || "Employee"}`}
                        >
                          <MessageSquare className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                          <span className="hidden sm:inline">Chat</span>
                        </button>
                      </div>
                    </div>
                  ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Chat Messages Window (8 cols on desktop) */}
          <div
            className={`flex-col flex-1 md:flex-none h-full min-h-0 min-w-0 bg-white overflow-hidden relative ${
              !activeConversationId ? "hidden md:flex md:col-span-8" : "flex md:col-span-8"
            }`}
          >
            {activeConversationId && activeConversation ? (
              (() => {
                const activeChatName =
                  activeConversation.type === "GROUP"
                    ? activeConversation.name || "Group Chat"
                    : activeConversation.otherUser?.name || activeConversation.name || "Direct Chat";
                const activeInitials = (activeChatName || "DC").slice(0, 2).toUpperCase();

                return (
                  <>
                    {/* Chat Top Banner */}
                    <div className="p-2.5 sm:p-3.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shadow-2xs shrink-0">
                      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                        {/* Mobile Back Button to Return to Conversations */}
                        <button
                          type="button"
                          onClick={() => setActiveConversationId(null)}
                          className="md:hidden p-1.5 -ml-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition shrink-0"
                          title="Back to chats"
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center font-bold text-xs sm:text-sm shrink-0">
                          {activeConversation.type === "GROUP" ? (
                            <Users className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
                          ) : (
                            activeInitials
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                            <h2 className="font-black text-sm text-slate-900 truncate min-w-0">
                              {activeChatName}
                            </h2>
                            {activeConversation.type === "DIRECT" ? (
                              <span className="text-[10px] font-mono px-1.5 sm:px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold flex items-center gap-1 shrink-0">
                                <User className="w-2.5 h-2.5" />
                                <span>1-on-1<span className="hidden sm:inline"> Direct Chat</span></span>
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono px-1.5 sm:px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200 font-bold flex items-center gap-1 shrink-0">
                                <Users className="w-2.5 h-2.5" />
                                <span className="sm:hidden">Group ({activeConversation.participantsCount || activeConversation.participants?.length || 0})</span>
                                <span className="hidden sm:inline">Super Admin Group ({activeConversation.participantsCount || activeConversation.participants?.length || 0} members)</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 truncate">
                            {activeConversation.type === "DIRECT" && activeConversation.otherUser ? (
                              <>
                                <span className="font-semibold text-slate-700">
                                  {activeConversation.otherUser.role || "USER"}
                                </span>
                                <span>&bull;</span>
                                <span className="truncate">{activeConversation.otherUser.email || ""}</span>
                              </>
                            ) : (
                              <span className="truncate">
                                {activeConversation.description || "Custom channel created by Super Admin"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeConversation.type === "DIRECT" && activeConversation.otherUser?.phone && (
                          <ContactActions
                            phone={activeConversation.otherUser.phone}
                            message={`Namaste ${activeConversation.otherUser.name},`}
                            className="hidden sm:flex"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => loadMessages(activeConversationId)}
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
                          title="Refresh messages"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Messages Body (Isolated scroll container - does not expand page downwards) */}
                    <div
                      ref={messagesContainerRef}
                      onScroll={handleScroll}
                      className="flex-1 min-h-0 p-3 sm:p-4 overflow-y-auto overscroll-y-contain space-y-3 bg-slate-50/50"
                    >
                      {messagesLoading && messages.length === 0 ? (
                        <div className="py-20 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                          <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
                          <span>Loading messages...</span>
                        </div>
                      ) : messages.length === 0 ? (
                        <div className="py-20 text-center max-w-sm mx-auto space-y-2">
                          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                            <MessageSquare className="w-6 h-6" />
                          </div>
                          <div className="text-sm font-bold text-slate-800">No Messages Yet</div>
                          <div className="text-xs text-slate-500">
                            Say hello or share an inspection photo to start chatting! Messages are saved securely in the database.
                          </div>
                        </div>
                      ) : (
                        messages.map((m) => {
                          const senderName = m.sender?.name || "User";
                          const senderRole = m.sender?.role || "";

                          const isVoiceNote = Boolean(
                            m.imageUrl &&
                            (
                              /\.(weba|ogg|oga|mp3|m4a|wav|aac)($|\?)/i.test(m.imageUrl) ||
                              m.imageUrl.startsWith("data:audio/") ||
                              m.content?.startsWith("[Voice Note]") ||
                              m.content?.startsWith("[Audio]")
                            )
                          );

                          const isDocument = Boolean(
                            m.imageUrl &&
                            !isVoiceNote &&
                            (
                              /\.(pdf|doc|docx|xls|xlsx|txt|csv)($|\?)/i.test(m.imageUrl) ||
                              m.imageUrl.startsWith("data:application/pdf") ||
                              m.content?.startsWith("[Document") ||
                              m.content?.startsWith("[PDF")
                            )
                          );

                          const isVideo = Boolean(
                            m.imageUrl &&
                            !isVoiceNote &&
                            !isDocument &&
                            (
                              m.content === "[Video]" ||
                              m.content?.startsWith("[Video]") ||
                              /\.(mp4|webm|mov|3gp|avi)($|\?)/i.test(m.imageUrl) ||
                              m.imageUrl.startsWith("data:video/")
                            )
                          );

                          const isPhoto = Boolean(m.imageUrl && !isVoiceNote && !isDocument && !isVideo);

                          const hasCaption = Boolean(
                            m.content &&
                            m.content !== "[Photo]" &&
                            m.content !== "[Video]" &&
                            !m.content.startsWith("[Voice Note]") &&
                            !m.content.startsWith("[Document")
                          );

                          const isEditing = editingMessageId === m.id;
                          const canEdit = m.isMine;
                          const canDelete = m.isMine || isSuperAdmin;

                          return (
                            <div
                              key={m.id}
                              className={`flex flex-col ${m.isMine ? "items-end" : "items-start"} group relative`}
                            >
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mb-1 px-1 text-[10px] text-slate-500 max-w-full">
                                {!m.isMine && (
                                  <span className="font-bold text-emerald-800">
                                    {senderName} {senderRole ? `(${senderRole})` : ""}
                                  </span>
                                )}
                              </div>

                              <div className={`flex items-end gap-1.5 w-full max-w-full ${m.isMine ? "justify-end" : "justify-start"}`}>
                                {/* Action Buttons Toolbar for Edit & Delete */}
                                {!isEditing && (canEdit || canDelete) && (
                                  <div
                                    className={`${
                                      m.isMine ? "order-1" : "order-2"
                                    } opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity duration-150 flex items-center gap-0.5 bg-white border border-slate-200 shadow-xs rounded-lg p-0.5 shrink-0 mb-1`}
                                  >
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => handleStartEdit(m)}
                                        className="p-1 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded transition cursor-pointer"
                                        title="Edit message"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {canDelete && (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteMessageId(m.id)}
                                        className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
                                        title="Delete message"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                )}

                                <div
                                  className={`${
                                    m.isMine ? "order-2" : "order-1"
                                  } min-w-0 max-w-[calc(100%-3rem)] sm:max-w-md p-2.5 rounded-2xl text-xs leading-relaxed shadow-xs ${
                                    m.isMine
                                      ? "bg-[#0b3b32] text-white rounded-tr-xs"
                                      : "bg-white text-slate-900 border border-slate-200/90 rounded-tl-xs"
                                  }`}
                                >
                                  {/* Voice Note Player */}
                                  {isVoiceNote && m.imageUrl && (
                                    <VoiceNoteBubble url={m.imageUrl} isMine={m.isMine} />
                                  )}

                                  {/* Document / PDF Bubble */}
                                  {isDocument && m.imageUrl && (
                                    <DocumentBubble url={m.imageUrl} filename={m.content} isMine={m.isMine} />
                                  )}

                                  {/* Shared Video */}
                                  {isVideo && m.imageUrl && (
                                    <div className="relative group overflow-hidden rounded-xl bg-slate-950 p-0.5">
                                      <video
                                        src={m.imageUrl}
                                        controls
                                        playsInline
                                        preload="metadata"
                                        className="max-h-72 w-auto max-w-full rounded-xl object-contain bg-black"
                                      />
                                    </div>
                                  )}

                                  {/* Shared Photo */}
                                  {isPhoto && m.imageUrl && (
                                    <div className="relative group overflow-hidden rounded-xl bg-slate-950/10 cursor-pointer">
                                      <img
                                        src={m.imageUrl}
                                        alt="Shared in chat"
                                        onClick={() => setFullscreenImage(m.imageUrl || null)}
                                        className="max-h-72 w-auto max-w-full rounded-xl object-contain transition duration-200 group-hover:scale-101"
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                        onError={(e) => {
                                          const target = e.currentTarget;
                                          target.onerror = null;
                                          target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='260' height='120' viewBox='0 0 260 120'%3E%3Crect width='260' height='120' fill='%23f1f5f9' rx='10'/%3E%3Ctext x='130' y='65' text-anchor='middle' font-family='sans-serif' font-size='12' fill='%2364748b'%3E📷 Photo unavailable%3C/text%3E%3C/svg%3E";
                                        }}
                                      />
                                      <div
                                        onClick={() => setFullscreenImage(m.imageUrl || null)}
                                        className="hover-hint-only hidden md:flex absolute inset-0 bg-slate-950/40 opacity-0 md:group-hover:opacity-100 transition items-center justify-center gap-1.5 text-white font-bold text-xs rounded-xl"
                                      >
                                        <Eye className="w-4 h-4" />
                                        <span>Click to preview</span>
                                      </div>
                                    </div>
                                  )}

                                  {/* Inline Edit Form when isEditing is true */}
                                  {isEditing ? (
                                    <div className="w-[min(260px,100%)] sm:w-[300px] space-y-2 mt-1">
                                      <div className="text-[10px] text-amber-400 font-bold uppercase tracking-wider flex items-center gap-1">
                                        <Pencil className="w-3 h-3" />
                                        <span>Update Message</span>
                                      </div>
                                      <textarea
                                        value={editingContent}
                                        onChange={(e) => setEditingContent(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSaveEdit(m.id);
                                          } else if (e.key === "Escape") {
                                            handleCancelEdit();
                                          }
                                        }}
                                        rows={2}
                                        className="w-full p-2 text-xs bg-slate-800 text-white rounded-lg border border-amber-400/50 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none font-sans"
                                        placeholder="Update your message..."
                                        autoFocus
                                      />
                                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                                        <span className="hidden sm:inline">Esc to cancel • Enter to save</span>
                                        <div className="flex items-center gap-1.5 ml-auto">
                                          <button
                                            type="button"
                                            onClick={handleCancelEdit}
                                            disabled={updatingMessage}
                                            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition cursor-pointer"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleSaveEdit(m.id)}
                                            disabled={updatingMessage || !editingContent.trim()}
                                            className="px-3 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                          >
                                            {updatingMessage ? (
                                              <div className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                                            ) : (
                                              <Check className="w-3 h-3" />
                                            )}
                                            <span>Save</span>
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    /* Caption or text content */
                                    hasCaption && (
                                      <div
                                        className={`whitespace-pre-wrap break-words ${
                                          m.imageUrl ? "mt-2 pt-1 border-t border-white/10 px-0.5" : "px-0.5"
                                        }`}
                                      >
                                        {m.content}
                                      </div>
                                    )
                                  )}

                                  {/* Bottom metadata row inside WhatsApp bubble */}
                                  <div className="flex items-center justify-end gap-1 mt-1 text-[9px] text-slate-400 select-none">
                                    <span suppressHydrationWarning>
                                      {m.createdAt
                                        ? new Date(m.createdAt).toLocaleTimeString([], {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          })
                                        : ""}
                                    </span>
                                    {m.isEdited && <span className="italic">• edited</span>}
                                    {m.isSending ? (
                                      <span className="flex items-center gap-1 text-emerald-400 font-bold">
                                        <span className="w-2.5 h-2.5 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin inline-block" />
                                        <span>Sending...</span>
                                      </span>
                                    ) : m.uploadFailed ? (
                                      <span className="text-rose-400 font-bold">Failed</span>
                                    ) : m.isMine ? (
                                      <CheckCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 inline" />
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Floating Jump to Latest Button */}
                    {showScrollBottomBtn && (
                      <button
                        type="button"
                        onClick={() => scrollToBottom(true)}
                        className="absolute bottom-16 sm:bottom-20 right-4 sm:right-6 z-20 px-3.5 py-1.5 bg-slate-900/90 hover:bg-slate-900 text-amber-400 font-bold text-xs rounded-full shadow-lg flex items-center gap-1.5 backdrop-blur-xs transition transform hover:scale-105 active:scale-95 border border-slate-700 animate-in fade-in slide-in-from-bottom-2"
                        title="Scroll to latest messages"
                      >
                        <ChevronDown className="w-4 h-4 animate-bounce" />
                        <span>Latest messages</span>
                      </button>
                    )}

                    {/* Action Error Banner */}
                    {actionError && (
                      <div className="p-2.5 px-3 bg-rose-50 border-t border-rose-200 text-xs text-rose-800 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                          <span className="truncate">{actionError}</span>
                          {(actionError.toLowerCase().includes("microphone") || actionError.toLowerCase().includes("audio")) && (
                            <button
                              type="button"
                              onClick={() => setShowAudioFallbackModal(true)}
                              className="ml-2 text-rose-700 underline font-semibold hover:text-rose-900 shrink-0 cursor-pointer"
                            >
                              Options / Upload File
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setActionError(null)}
                          className="p-1 text-rose-500 hover:text-rose-700 rounded cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* WhatsApp-style Attachment Popup Menu */}
                    {showAttachMenu && (
                      <div className="absolute bottom-16 left-3 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-40 flex flex-col gap-1 w-52 animate-in fade-in slide-in-from-bottom-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            fileInputRef.current?.click();
                          }}
                          className="flex items-center gap-3 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 rounded-xl transition cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                            <ImageIcon className="w-4 h-4" />
                          </div>
                          <div className="text-left">
                            <div>Photos &amp; Videos</div>
                            <div className="text-[10px] text-slate-400 font-normal">Multiple images or clips</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            docInputRef.current?.click();
                          }}
                          className="flex items-center gap-3 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-purple-50 hover:text-purple-700 rounded-xl transition cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="text-left">
                            <div>Document / PDF</div>
                            <div className="text-[10px] text-slate-400 font-normal">PDFs, Sheets, Docs</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            audioInputRef.current?.click();
                          }}
                          className="flex items-center gap-3 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700 rounded-xl transition cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                            <Volume2 className="w-4 h-4" />
                          </div>
                          <div className="text-left">
                            <div>Audio / Voice File</div>
                            <div className="text-[10px] text-slate-400 font-normal">MP3, WAV, Voice memo</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            startVoiceRecording();
                          }}
                          className="flex items-center gap-3 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-700 rounded-xl transition cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center">
                            <Mic className="w-4 h-4" />
                          </div>
                          <div className="text-left">
                            <div>Record Voice Note</div>
                            <div className="text-[10px] text-slate-400 font-normal">Record live audio</div>
                          </div>
                        </button>
                      </div>
                    )}

                    {/* Hidden Native File Pickers with 'multiple' attribute */}
                    <input
                      type="file"
                      ref={fileInputRef}
                      accept="image/*,video/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.mp4,.mov,.webm,.3gp,.avi,.mkv"
                      multiple
                      onChange={handleFilesSelect}
                      className="sr-only"
                    />

                    <input
                      type="file"
                      ref={docInputRef}
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,application/pdf"
                      multiple
                      onChange={handleFilesSelect}
                      className="sr-only"
                    />

                    <input
                      type="file"
                      ref={audioInputRef}
                      accept="audio/*,.mp3,.wav,.m4a,.ogg,.weba,.webm,.aac,.flac,.opus"
                      multiple
                      onChange={handleFilesSelect}
                      className="sr-only"
                    />

                    {/* WhatsApp-Style Message Input Box */}
                    <div className="relative p-2 sm:p-2.5 border-t border-slate-200 bg-[#f0f2f5] flex items-center gap-2 shrink-0 w-full min-w-0">
                      {isRecording ? (
                        /* Live Voice Recording Status Bar */
                        <div className="flex-1 flex items-center justify-between gap-3 px-4 py-2 bg-rose-50 border border-rose-200 rounded-2xl animate-in fade-in">
                          <div className="flex items-center gap-2.5">
                            <span className="w-3 h-3 rounded-full bg-rose-600 animate-ping shrink-0" />
                            <span className="text-xs font-bold text-rose-900">Recording Voice Note...</span>
                            <span className="font-mono text-xs font-black text-rose-700 px-2 py-0.5 bg-rose-100 rounded-md">
                              {Math.floor(recordingSeconds / 60)}:{recordingSeconds % 60 < 10 ? "0" : ""}{recordingSeconds % 60}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={cancelVoiceRecording}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-100 rounded-xl transition cursor-pointer"
                              title="Discard recording"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={stopAndSendVoiceRecording}
                              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                              title="Send voice note"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Send</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* Standard WhatsApp Composer Form */
                        <form
                          onSubmit={handleSendMessage}
                          className="flex-1 flex items-center gap-2 min-w-0"
                        >
                          {/* Attachment (Paperclip) Button */}
                          <button
                            type="button"
                            onClick={() => setShowAttachMenu((prev) => !prev)}
                            disabled={sending}
                            className={`p-2.5 rounded-full transition shrink-0 flex items-center justify-center cursor-pointer ${
                              showAttachMenu
                                ? "bg-emerald-600 text-white shadow-xs"
                                : "text-slate-600 hover:text-emerald-700 hover:bg-slate-200"
                            } disabled:opacity-50`}
                            title="Attach photos, videos, voice note, or PDF"
                          >
                            <Paperclip className="w-4 h-4" />
                          </button>

                          {/* Message Text Input */}
                          <input
                            type="text"
                            placeholder={t("chat.typeMessage", "Type a message... (Press Enter to send)")}
                            value={messageInput}
                            onChange={(e) => setMessageInput(e.target.value)}
                            onPaste={handleInputPaste}
                            className="flex-1 min-w-0 px-4 py-2.5 bg-white border border-slate-200 rounded-2xl text-xs sm:text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none placeholder:text-slate-400 shadow-2xs"
                            disabled={sending}
                          />

                          {/* Right Action Button: Send if has text/files; Mic if empty */}
                          {messageInput.trim() ? (
                            <button
                              type="submit"
                              disabled={sending}
                              className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition disabled:opacity-50 shadow-sm shrink-0 cursor-pointer transform active:scale-95"
                              title="Send message"
                            >
                              {sending ? (
                                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                              ) : (
                                <Send className="w-4 h-4 ml-0.5 shrink-0" />
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={startVoiceRecording}
                              disabled={sending}
                              className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition disabled:opacity-50 shadow-sm shrink-0 cursor-pointer transform active:scale-95"
                              title="Record voice note"
                            >
                              <Mic className="w-4 h-4 shrink-0" />
                            </button>
                          )}
                        </form>
                      )}
                    </div>
                  </>
                );
              })()
            ) : (
              /* No Active Conversation Selected */
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50/50">
                <div className="w-16 h-16 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-md mb-4">
                  <MessageSquare className="w-8 h-8" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {t("chat.selectConversation", "Select an employee to start chatting")}
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mt-1 leading-relaxed">
                  Choose someone from the left list or open All Staff to start a 1-on-1 conversation. Super Admins can also create group chats.
                </p>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("employees")}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs transition"
                  >
                    Browse All Staff
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SUPER ADMIN GROUP CREATION MODAL */}
      {showCreateGroupModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto animate-fade-in"
          onClick={() => setShowCreateGroupModal(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>{t("chat.createGroupTitle", "Create Team Chat Group")}</span>
                    <span className="text-[10px] font-mono bg-amber-500 text-slate-950 font-black px-1.5 py-0.5 rounded uppercase">
                      Super Admin Only
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Groups are only created when Super Admin explicitly initiates them
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowCreateGroupModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="p-5 space-y-4 flex-1 overflow-y-auto">
              {groupError && <Alert tone="error">{groupError}</Alert>}

              {/* Group Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  {t("chat.groupName", "Group Name")} *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Skyline Site Engineers, Core Management"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  required
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  {t("chat.groupDescription", "Description (Optional)")}
                </label>
                <input
                  type="text"
                  placeholder="e.g. Fast-track coordination for Tower 2 casting"
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>

              {/* Member Selection Checklist */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 uppercase">
                    {t("chat.selectMembers", "Select Employees to Include")} * ({selectedMemberIds.length} selected)
                  </label>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={selectAllEmployees}
                      className="text-amber-600 hover:underline font-bold"
                    >
                      Select All
                    </button>
                    <span>&bull;</span>
                    <button
                      type="button"
                      onClick={clearAllEmployees}
                      className="text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl max-h-48 overflow-y-auto divide-y divide-slate-100 p-1 bg-slate-50/50">
                  {employees
                    .filter((e) => !e.isCurrentUser)
                    .map((emp) => {
                      const isChecked = selectedMemberIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className="p-2 hover:bg-white rounded-lg flex items-center justify-between cursor-pointer transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleMemberSelection(emp.id)}
                              className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-slate-900 truncate">
                                {emp.name}
                              </div>
                              <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                                <span className="font-mono bg-slate-200 px-1 rounded text-slate-700 font-semibold">
                                  {emp.role}
                                </span>
                                <span className="truncate">{emp.email}</span>
                              </div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>

              {/* Notice */}
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  As Super Admin, creating this group allows all selected members to view and participate in this shared channel.
                </span>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateGroupModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup}
                  className="flex items-center gap-1.5 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs shadow-md transition disabled:opacity-50"
                >
                  <Users className="w-4 h-4" />
                  <span>{creatingGroup ? "Creating Group..." : t("chat.createGroupBtn", "Create Group")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Viewer Modal */}
      {fullscreenImage && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto cursor-pointer animate-in fade-in duration-150"
          onClick={() => setFullscreenImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90dvh] flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const isFullscreenVideo = Boolean(
                fullscreenImage &&
                (
                  /\.(mp4|webm|mov|3gp|avi)($|\?)/i.test(fullscreenImage) ||
                  fullscreenImage.startsWith("data:video/") ||
                  messages.some((msg) => msg.imageUrl === fullscreenImage && (msg.content === "[Video]" || msg.content?.startsWith("[Video]")))
                )
              );

              return (
                <>
                  <div className="w-full flex items-center justify-between pb-3 text-white">
                    <span className="text-xs font-semibold flex items-center gap-1.5 text-slate-300">
                      {isFullscreenVideo ? (
                        <Video className="w-4 h-4 text-amber-400" />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-amber-400" />
                      )}
                      <span>
                        {isFullscreenVideo ? "Shared Video Preview" : "Shared Photo Preview"}
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <a
                        href={fullscreenImage}
                        download="chat-media"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition"
                        title="Download / Open original full size"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setFullscreenImage(null)}
                        className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition"
                        title="Close preview"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                  {isFullscreenVideo ? (
                    <video
                      src={fullscreenImage}
                      controls
                      autoPlay
                      playsInline
                      className="max-h-[78dvh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-slate-700 bg-black"
                    />
                  ) : (
                    <img
                      src={fullscreenImage}
                      alt="Shared full photo"
                      className="max-h-[78dvh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-slate-700"
                    />
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
      {/* Confirm Delete Message Modal */}
      {confirmDeleteMessageId && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fade-in"
          onClick={() => setConfirmDeleteMessageId(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900">Delete Message</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Are you sure you want to delete this message? This will remove it for everyone.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs text-slate-700 italic max-h-24 overflow-y-auto">
              &ldquo;{messages.find((m) => m.id === confirmDeleteMessageId)?.content || "[Photo]"}&rdquo;
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteMessageId(null)}
                disabled={Boolean(deletingMessageId)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteMessage(confirmDeleteMessageId)}
                disabled={Boolean(deletingMessageId)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {deletingMessageId ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NO MICROPHONE HARDWARE DETECTED / AUDIO FALLBACK MODAL */}
      {showAudioFallbackModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto animate-fade-in"
          onClick={() => setShowAudioFallbackModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                  <Mic className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">Microphone Hardware Not Detected</h2>
                  <p className="text-[11px] text-slate-400">Audio input device status on this computer</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAudioFallbackModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-slate-600">
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-emerald-950">Browser Permission: Granted</strong>
                  <span>Your browser allows microphone access for this website.</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-amber-950">Hardware Status: No Microphone Found</strong>
                  <span>Windows reports that no physical microphone, headset, or active audio input is plugged into this computer.</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1.5 leading-relaxed">
                <p className="font-semibold text-slate-900">To record live voice notes:</p>
                <ul className="list-disc list-inside space-y-1 pl-1">
                  <li>Plug in earphones, headphones, or a USB microphone.</li>
                  <li>Check Windows <strong>Settings &gt; System &gt; Sound</strong> to ensure an input device is active.</li>
                </ul>
                <p className="pt-1 text-slate-500">
                  Or, you can select any recorded audio file from your computer to send as a voice note right now:
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAudioFallbackModal(false);
                    audioInputRef.current?.click();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Upload Audio File</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAudioFallbackModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
