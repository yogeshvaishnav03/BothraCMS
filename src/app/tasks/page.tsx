"use client";

import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { useTablePagination, ShowEntriesControl, TablePagination } from "@/components/ui/ExcelTable";
import React, { useEffect, useState, useMemo } from "react";
import Shell from "@/components/layout/Shell";
import { formatDate } from "@/lib/formatters";
import {
  CheckSquare,
  Camera,
  Plus,
  Search,
  Filter,
  Clock,
  AlertTriangle,
  CheckCircle2,
  X,
  User,
  Paperclip,
  MessageSquare,
  History,
  ShieldCheck,
  Send,
  HelpCircle,
  AlertCircle,
  Calendar,
  Trash2,
  Edit2,
  Tag,
  Building,
  GitCommitHorizontal,
} from "lucide-react";
import AttachmentManager from "@/components/attachments/AttachmentManager";
import { uploadClientMedia } from "@/lib/upload-client";
import AuditHistoryModal from "@/components/audit/AuditHistoryModal";
import TaskTimeline from "@/components/tasks/TaskTimeline";
import SearchableSelect from "@/components/ui/SearchableSelect";
import SearchableMultiSelect from "@/components/ui/SearchableMultiSelect";
import { canUser } from "@/lib/permissions";
import { useActiveSite } from "@/hooks/useActiveSite";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import { istDateKey } from "@/lib/ist-date";
import {
  TASK_PRIORITY_OPTIONS,
  formatPriorityLabel,
  getAutoReminderMessage,
  normalizePriority,
} from "@/lib/task-reminder";

// Safely fetch and parse JSON with cache-busting to ensure fresh tables
async function safeFetchJson(url: string, init?: RequestInit): Promise<any> {
  try {
    const isGet = !init || !init.method || init.method.toUpperCase() === "GET";
    const finalUrl = isGet ? `${url}${url.includes("?") ? "&" : "?"}_t=${Date.now()}` : url;
    const finalInit: RequestInit = {
      cache: "no-store",
      ...init,
      headers: {
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
        ...(init?.headers || {}),
      },
    };
    const res = await fetch(finalUrl, finalInit);
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      return await res.json();
    }
    return { success: false, data: [] };
  } catch {
    return { success: false, data: [] };
  }
}

export default function TasksPage() {
  const { activeSiteId, setActiveSiteId } = useActiveSite();
  const { refreshUser, refreshSites, sites } = useAppSession();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [localSites, setLocalSites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const isAdmin = currentUser?.role === "SUPER_ADMIN" || currentUser?.role === "ORG_ADMIN" || currentUser?.role === "ADMIN";
  const canWriteTasks = canUser(currentUser, "tasks:write");

  // Filters
  const [filterTab, setFilterTab] = useState("all"); // all, pending, overdue, completed, verified, my_tasks, assigned_by_me, requests
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [search, setSearch] = useState("");

  // Create Task Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [priority, setPriority] = useState<string>("DAILY");
  const [assigneeUserId, setAssigneeUserId] = useState("");
  const [assigneeUserIds, setAssigneeUserIds] = useState<string[]>([]);
  const [dueAt, setDueAt] = useState(() => istDateKey());
  const [createModalSuccessNotice, setCreateModalSuccessNotice] = useState<string | null>(null);
  const [isBulkTaskMode, setIsBulkTaskMode] = useState(false);
  const [bulkTasks, setBulkTasks] = useState<Array<{ title: string; description: string }>>([
    { title: "", description: "" },
  ]);

  // Edit Task Modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingTask, setEditingTask] = useState<any>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPriority, setEditPriority] = useState<string>("DAILY");
  const [editAssigneeUserId, setEditAssigneeUserId] = useState("");
  const [editDueAt, setEditDueAt] = useState(() => istDateKey());
  const [editReason, setEditReason] = useState("");

  // Status Update Modal state
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusTask, setStatusTask] = useState<any>(null);
  const [newStatus, setNewStatus] = useState("COMPLETED");
  const [statusNote, setStatusNote] = useState("");

  // Comments / Assistance Requests Modal state
  const [showCommentsModal, setShowCommentsModal] = useState(false);
  const [activeTaskForComments, setActiveTaskForComments] = useState<any>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [newCommentContent, setNewCommentContent] = useState("");
  const [newCommentType, setNewCommentType] = useState<"COMMENT" | "QUESTION" | "ASSISTANCE_REQUEST">("COMMENT");
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [pendingDeleteTask, setPendingDeleteTask] = useState<{ id: string; title: string } | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);

  // Attachments Modal state
  const [showAttachmentsModal, setShowAttachmentsModal] = useState(false);
  const [activeTaskForAttachments, setActiveTaskForAttachments] = useState<any>(null);
  const [createAttachments, setCreateAttachments] = useState<File[]>([]);

  // Audit History Modal state
  const [auditTarget, setAuditTarget] = useState<{ id: string; title: string } | null>(null);
  const [timelineTask, setTimelineTask] = useState<any>(null);
  const deepLinkHandled = React.useRef(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = () => {
    setLoading(true);
    let url = "/api/tasks?";
    if (filterTab === "requests") {
      // Fetch request tasks
      url += `taskType=REQUEST_OWNER,REQUEST_MANAGER,REQUEST_ARCHITECT&`;
    } else if (filterTab !== "all") {
      url += `filter=${filterTab}&`;
    }
    if (selectedEmployeeId) {
      url += `employeeId=${selectedEmployeeId}&`;
    }

    Promise.all([
      safeFetchJson(url),
      safeFetchJson("/api/projects"),
      safeFetchJson("/api/chat/employees"),
      refreshSites().then((s) => ({ success: true, data: s })).catch(() => safeFetchJson("/api/sites")),
      refreshUser().then((user) => ({ success: Boolean(user), data: { user } })),
    ])
      .then(([tasksRes, projRes, empRes, sitesRes, authRes]) => {
        if (authRes && authRes.success && authRes.data?.user) {
          setCurrentUser(authRes.data.user);
        }
        if (tasksRes && tasksRes.success) {
          const rawTasks = Array.isArray(tasksRes.data)
            ? tasksRes.data
            : Array.isArray(tasksRes.data?.tasks)
            ? tasksRes.data.tasks
            : [];
          setTasks(rawTasks);
        }
        if (projRes && projRes.success) {
          const rawProj = Array.isArray(projRes.data)
            ? projRes.data
            : Array.isArray(projRes.data?.projects)
            ? projRes.data.projects
            : [];
          setProjects(rawProj);
          setProjectId((prev) => {
            if (prev && (prev === "OTHER" || rawProj.some((p: any) => p.id === prev))) {
              return prev;
            }
            return rawProj.length > 0 ? rawProj[0].id : "OTHER";
          });
        }
        if (empRes && empRes.success) {
          const rawEmp = Array.isArray(empRes.data?.employees)
            ? empRes.data.employees
            : Array.isArray(empRes.data)
            ? empRes.data
            : [];
          setEmployees(rawEmp);
        }
        if (sitesRes && sitesRes.success) {
          const rawSites = Array.isArray(sitesRes.data)
            ? sitesRes.data
            : Array.isArray(sitesRes.data?.sites)
            ? sitesRes.data.sites
            : [];
          setLocalSites(rawSites);
        }
      })
      .catch((err) => {
        console.error("Authoritative tasks load failed:", err);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterTab, selectedEmployeeId, activeSiteId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowCreateModal(false);
        setShowEditModal(false);
        setShowStatusModal(false);
        setShowCommentsModal(false);
        setShowAttachmentsModal(false);
        setAuditTarget(null);
        setPendingDeleteTask(null);
      }
    };
    if (showCreateModal || showEditModal || showStatusModal || showCommentsModal || showAttachmentsModal || auditTarget || pendingDeleteTask) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
      return () => {
        document.body.style.overflow = "";
        window.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [showCreateModal, showEditModal, showStatusModal, showCommentsModal, showAttachmentsModal, auditTarget, pendingDeleteTask]);

  // Notifications link to /tasks?task=<id>: open that task's history once the list is in.
  useEffect(() => {
    if (deepLinkHandled.current || loading) return;
    const id = new URLSearchParams(window.location.search).get("task");
    if (!id) return;
    deepLinkHandled.current = true;
    const found = tasks.find((x) => x.id === id);
    if (found) {
      setTimelineTask(found);
    } else {
      safeFetchJson(`/api/tasks/${id}`).then((res) => {
        if (res?.success && res.data) {
          setTimelineTask(res.data);
          setTasks((prev) => (prev.some((x) => x.id === res.data.id) ? prev : [res.data, ...prev]));
        }
      });
    }
  }, [loading, tasks]);

  const loadComments = (taskId: string) => {
    setCommentsLoading(true);
    safeFetchJson(`/api/tasks/${taskId}/comments`)
      .then((res) => {
        if (res && res.success) {
          setComments(Array.isArray(res.data) ? res.data : []);
        }
      })
      .catch(console.error)
      .finally(() => setCommentsLoading(false));
  };

  const handleOpenComments = (task: any) => {
    setActiveTaskForComments(task);
    setShowCommentsModal(true);
    loadComments(task.id);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTaskForComments || !newCommentContent.trim()) return;

    setCommentSubmitting(true);
    setCommentError(null);
    try {
      const res = await fetch(`/api/tasks/${activeTaskForComments.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: newCommentContent.trim(),
          type: newCommentType,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setNewCommentContent("");
        loadComments(activeTaskForComments.id);
        loadData();
      } else {
        setCommentError(data.error?.message || "Could not post comment. Please try again.");
      }
    } catch {
      setCommentError("Network error while posting comment. Check your connection and try again.");
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleToggleBulkMode = () => {
    if (!isBulkTaskMode) {
      if (title.trim() || description.trim()) {
        setBulkTasks([{ title, description }]);
      } else if (bulkTasks.length === 0) {
        setBulkTasks([{ title: "", description: "" }]);
      }
      setIsBulkTaskMode(true);
    } else {
      const first = bulkTasks[0];
      if (first) {
        if (first.title) setTitle(first.title);
        if (first.description) setDescription(first.description);
      }
      setIsBulkTaskMode(false);
    }
  };

  const handleCreateTask = async (e?: React.FormEvent, keepOpen = false) => {
    if (e) e.preventDefault();
    if (submitting) return;

    const tasksToCreate: Array<{ title: string; description?: string }> = isBulkTaskMode
      ? bulkTasks
          .map((t) => ({
            title: t.title.trim(),
            description: t.description.trim() ? t.description.trim() : undefined,
          }))
          .filter((t) => t.title.length > 0)
      : title.trim()
      ? [
          {
            title: title.trim(),
            description: description.trim() ? description.trim() : undefined,
          },
        ]
      : [];

    if (tasksToCreate.length === 0) {
      setErrorMessage("Please enter at least one task title.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setCreateModalSuccessNotice(null);

    try {
      const targetProjId = projectId || (projects.length > 0 ? projects[0].id : "OTHER");
      const targetAssignees = assigneeUserIds.length > 0
        ? assigneeUserIds
        : assigneeUserId ? [assigneeUserId] : [];

      let totalTasksCreated = 0;
      const allIncomingTasks: any[] = [];

      for (const tItem of tasksToCreate) {
        const res = await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: targetProjId,
            title: tItem.title,
            description: tItem.description,
            priority,
            assigneeUserId: targetAssignees.length === 1 ? targetAssignees[0] : undefined,
            assigneeUserIds: targetAssignees.length > 0 ? targetAssignees : undefined,
            dueAt: dueAt ? new Date(dueAt).toISOString() : new Date().toISOString(),
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error?.message || `Failed to create task "${tItem.title}"`);
        }

        const count = data.data?.count || (Array.isArray(data.data?.tasks) ? data.data.tasks.length : 1);
        totalTasksCreated += count;
        if (data.data) {
          const incoming = Array.isArray(data.data?.tasks) ? data.data.tasks : [data.data];
          allIncomingTasks.push(...incoming);
        }
      }

      if (createAttachments.length > 0 && allIncomingTasks.length > 0) {
        for (const file of createAttachments) {
          const uploaded = await uploadClientMedia(file);
          for (const createdTask of allIncomingTasks) {
            if (!createdTask?.id) continue;
            await fetch("/api/attachments", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                entityType: "TASK",
                entityId: createdTask.id,
                fileId: uploaded.fileId,
                fileName: uploaded.fileName || file.name,
                mimeType: file.type || "application/octet-stream",
                fileSize: file.size,
                category: "OTHER",
              }),
            });
          }
        }
        setCreateAttachments([]);
      }

      const msg = totalTasksCreated > 1
        ? `Successfully created ${totalTasksCreated} tasks assigned to selected employees!`
        : `Task "${tasksToCreate[0].title}" created & assigned successfully!`;
      setStatusMessage(msg);

      if (keepOpen) {
        setCreateModalSuccessNotice(`✓ ${msg} Project, assignees & date preserved for next task.`);
        setTitle("");
        setDescription("");
        setBulkTasks([{ title: "", description: "" }]);
      } else {
        setShowCreateModal(false);
        setTitle("");
        setDescription("");
        setBulkTasks([{ title: "", description: "" }]);
        setIsBulkTaskMode(false);
        setDueAt(istDateKey());
        setAssigneeUserId("");
        setAssigneeUserIds([]);
        setPriority("DAILY");
        setProjectId(projects.length > 0 ? projects[0].id : "OTHER");
      }

      if (allIncomingTasks.length > 0) {
        setTasks((prev) => [...allIncomingTasks, ...prev.filter((t) => !allIncomingTasks.some((inc: any) => inc.id === t.id))]);
      }
      loadData();
      window.dispatchEvent(new CustomEvent("refreshTasks"));
    } catch (err: any) {
      setErrorMessage(`Error: ${err.message || "Network error while creating task."}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (task: any) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditDescription(task.description || "");
    setEditPriority(normalizePriority(task.priority));
    setEditAssigneeUserId(task.assigneeUserId || "");
    setEditDueAt(task.dueAt ? task.dueAt.slice(0, 10) : istDateKey());
    setEditReason("");
    setShowEditModal(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;

    if (!editReason || !editReason.trim()) {
      setErrorMessage("Reason for change is mandatory. Please state why this task is being modified.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/tasks/${editingTask.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          description: editDescription || undefined,
          priority: editPriority,
          assigneeUserId: editAssigneeUserId || null,
          dueAt: editDueAt ? new Date(editDueAt).toISOString() : null,
          reason: editReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not update task. Please check your entries.");
      } else {
        setStatusMessage(`Task "${editTitle}" updated.`);
        setShowEditModal(false);
        setEditingTask(null);
        loadData();
      }
    } catch {
      setErrorMessage("Network error while updating task. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTask) return;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/tasks/${statusTask.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          note: statusNote || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not update task status. Please try again.");
      } else {
        setStatusMessage(`Task "${statusTask.title}" updated to ${newStatus}.`);
        setShowStatusModal(false);
        setStatusTask(null);
        setStatusNote("");
        loadData();
        window.dispatchEvent(new CustomEvent("refreshNotifications"));
      }
    } catch {
      setErrorMessage("Network error while updating status. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTask = (id: string, taskTitle: string) => {
    setPendingDeleteTask({ id, title: taskTitle });
  };

  const executeDeleteTask = async () => {
    if (!pendingDeleteTask) return;
    const { id, title: taskTitle } = pendingDeleteTask;
    setDeletingTask(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/tasks?id=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not delete task. Please try again.");
        setPendingDeleteTask(null);
        return;
      }
      setStatusMessage(`Task "${taskTitle}" deleted.`);
      setTasks((prev) => prev.filter((t) => t.id !== id));
      setPendingDeleteTask(null);
      loadData();
    } catch (err: any) {
      setErrorMessage(`Network error while deleting task. Check your connection and try again.${err.message ? ` (${err.message})` : ""}`);
      setPendingDeleteTask(null);
    } finally {
      setDeletingTask(false);
    }
  };

  const isTaskOverdue = (task: any) => {
    if (!task.dueAt) return false;
    if (task.status === "COMPLETED" || task.status === "VERIFIED") return false;
    return new Date(task.dueAt).getTime() < Date.now();
  };

  const effectiveSites = useMemo(() => {
    if (Array.isArray(sites) && sites.length > 0) return sites;
    if (Array.isArray(localSites) && localSites.length > 0) return localSites;
    return [];
  }, [sites, localSites]);

  const activeSite = useMemo(() => {
    return effectiveSites.find((s: any) => s.id === activeSiteId) || null;
  }, [effectiveSites, activeSiteId]);

  const urlTaskId = useMemo(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("task");
    }
    return null;
  }, []);

  const availableProjects = useMemo(() => {
    if (!activeSiteId) return projects;
    const siteProjs = projects.filter((p) => p.siteId === activeSiteId);
    return siteProjs.length > 0 ? siteProjs : projects;
  }, [projects, activeSiteId]);

  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const filteredTasks = safeTasks.filter((t) => {
    // If user opened a specific task link (?task=<id>), always keep it visible!
    if (urlTaskId && t.id === urlTaskId) return true;

    // Strict user visibility rule: non-admin users only see tasks assigned to them or created by them
    if (!isAdmin && currentUser?.id) {
      const isAssigned = t.assigneeUserId === currentUser.id;
      const isCreator = t.createdBy === currentUser.id;
      if (!isAssigned && !isCreator) return false;
    }

    if (activeSiteId) {
      const taskSiteId = t.project?.siteId || projects.find((p) => p.id === t.projectId)?.siteId;
      if (taskSiteId && taskSiteId !== activeSiteId) return false;
      if (!taskSiteId && t.projectId && t.projectId !== "OTHER" && t.projectId !== activeSiteId) return false;
    }
    return (
      (t.title || "").toLowerCase().includes(search.toLowerCase()) ||
      (t.description && t.description.toLowerCase().includes(search.toLowerCase())) ||
      (t.assignee?.name && t.assignee.name.toLowerCase().includes(search.toLowerCase())) ||
      (t.project?.name && t.project.name.toLowerCase().includes(search.toLowerCase()))
    );
  });

  const groupedTasks = React.useMemo(() => {
    const map = new Map<string, any>();
    for (const t of filteredTasks) {
      const dueDay = t.dueAt ? String(t.dueAt).slice(0, 10) : "";
      const key = `${t.title}__${t.projectId || ""}__${t.createdByUserId || ""}__${t.priority || ""}__${dueDay}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          ...t,
          groupedAssignees: t.assignee?.name ? [t.assignee.name] : [],
        });
      } else if (t.assignee?.name && !existing.groupedAssignees.includes(t.assignee.name)) {
        existing.groupedAssignees.push(t.assignee.name);
      }
    }
    return Array.from(map.values());
  }, [filteredTasks]);

  const tasksPagination = useTablePagination(groupedTasks);

  return (
    <Shell>
      <div className="space-y-6">
        {/* Header */}
        <PageHeader icon={CheckSquare} title="Tasks & Work" subtitle="Assign tasks to staff, track progress with site photos, and mark tasks complete.">

          {canWriteTasks && (
            <button
              onClick={() => {
                setProjectId((prev) => {
                  if (prev && (prev === "OTHER" || availableProjects.some((p: any) => p.id === prev))) {
                    return prev;
                  }
                  return availableProjects.length > 0 ? availableProjects[0].id : "OTHER";
                });
                setAssigneeUserIds([]);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create / Assign Task</span>
            </button>
          )}
        </PageHeader>

        {/* Feedback alerts */}
        {statusMessage && <Alert tone="success">{statusMessage}</Alert>}
        {errorMessage && <Alert tone="error">{errorMessage}</Alert>}

        {/* Filter controls */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Top row: Search bar + Site dropdown + Employee dropdown */}
          <div className="p-3 sm:p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-slate-100">
            {/* Search bar */}
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search tasks, descriptions, assignees, projects..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition"
              />
            </div>

            {/* Site selector dropdown */}
            <div className="flex items-center gap-1.5 shrink-0">
              <Building className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
              <select
                value={activeSiteId}
                onChange={(e) => setActiveSiteId(e.target.value)}
                className="w-full sm:w-auto text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                aria-label="Filter tasks by site"
              >
                <option value="">All Sites</option>
                {effectiveSites.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.code ? `(${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>

            {/* Employee selector - Admins can inspect any employee; non-admins are scoped to their own tasks */}
            {isAdmin ? (
              <div className="flex items-center gap-2 shrink-0">
                <User className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
                <select
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  className="w-full sm:w-auto text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                >
                  <option value="">All Employees</option>
                  {(Array.isArray(employees) ? employees : []).map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.role})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold shrink-0">
                <User className="w-3.5 h-3.5 text-amber-600" />
                <span>My & Assigned Tasks</span>
              </div>
            )}
          </div>

          {/* Bottom row: Status & Priority tabs */}
          <div className="p-2 sm:p-2.5 bg-slate-50/60 flex items-center gap-1.5 overflow-x-auto min-w-0">
            {[
              { id: "all", label: "All Tasks" },
              { id: "pending", label: "Pending" },
              { id: "overdue", label: "Overdue" },
              { id: "completed", label: "Completed" },
              { id: "verified", label: "Verified" },
              { id: "my_tasks", label: "My Tasks" },
              { id: "assigned_by_me", label: "Assigned by Me" },
              { id: "requests", label: "Approval Requests" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilterTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                  filterTab === tab.id
                    ? "bg-slate-900 text-white shadow-xs"
                    : "bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Active site filter banner indicator */}
        {activeSiteId && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-amber-50/90 border border-amber-200 rounded-xl text-xs text-amber-950">
            <div className="flex items-center gap-2 min-w-0">
              <Building className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="truncate">
                Active Site Filter: <strong>{activeSite?.name || "Selected Site"}</strong> ({filteredTasks.length} shown of {safeTasks.length} total tasks)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveSiteId("")}
              className="text-xs font-bold text-amber-900 underline hover:text-amber-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Show All Sites ({safeTasks.length})
            </button>
          </div>
        )}

        {/* Tasks List */}
        {loading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-28 bg-slate-200/60 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          activeSiteId && safeTasks.length > 0 ? (
            <div className="text-center py-12 bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <Building className="w-10 h-10 text-amber-500 mx-auto mb-2" />
              <div className="text-base font-bold text-slate-800">
                No tasks found for {activeSite?.name || "this site"}
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                You have {safeTasks.length} task{safeTasks.length > 1 ? "s" : ""} recorded across other sites or general operations.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveSiteId("")}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-lg shadow-sm transition cursor-pointer"
                >
                  View All Tasks ({safeTasks.length} across all sites)
                </button>
                {canWriteTasks && (
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm transition cursor-pointer"
                  >
                    + Create Task for {activeSite?.name || "This Site"}
                  </button>
                )}
              </div>
            </div>
          ) : safeTasks.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <CheckSquare className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <div className="text-base font-bold text-slate-800">No tasks created yet</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                No site tasks have been created yet. Click below to create your first site task and assign it to staff!
              </p>
              {canWriteTasks && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Create / Assign Task
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-12 bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <Search className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <div className="text-sm font-bold text-slate-700">No tasks match your filter</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Try clearing search terms or selecting &quot;All Tasks&quot;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setFilterTab("all");
                  setSelectedEmployeeId("");
                }}
                className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          )
        ) : (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-xs">
              <ShowEntriesControl
                pageSize={tasksPagination.pageSize}
                onPageSizeChange={tasksPagination.setPageSize}
              />
              <span className="text-xs text-slate-500">
                Showing {tasksPagination.startItem} to {tasksPagination.endItem} of {tasksPagination.filteredCount} tasks
              </span>
            </div>
            {tasksPagination.paginatedData.map((t) => {
              const overdue = isTaskOverdue(t);
              const commentCount = t.comments ? t.comments.length : 0;

              return (
                <div
                  key={t.id}
                  className={`bg-white rounded-xl border p-4 shadow-sm hover:border-slate-300 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    overdue ? "border-rose-300 bg-rose-50/20" : "border-slate-200"
                  }`}
                >
                  <div className="space-y-1.5 flex-1">
                    {/* Top Badges */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider inline-flex items-center gap-1 border ${
                          normalizePriority(t.priority) === "CRITICAL"
                            ? "bg-rose-100 text-rose-800 border-rose-300"
                            : normalizePriority(t.priority) === "GENERAL"
                            ? "bg-sky-100 text-sky-800 border-sky-300"
                            : "bg-amber-100 text-amber-800 border-amber-300"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            normalizePriority(t.priority) === "CRITICAL"
                              ? "bg-rose-600"
                              : normalizePriority(t.priority) === "GENERAL"
                              ? "bg-sky-600"
                              : "bg-amber-600"
                          }`}
                        />
                        <span>{formatPriorityLabel(t.priority)}</span>
                      </span>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                          t.status === "VERIFIED"
                            ? "bg-indigo-100 text-indigo-800 flex items-center gap-1"
                            : t.status === "COMPLETED"
                            ? "bg-emerald-100 text-emerald-800 flex items-center gap-1"
                            : t.status === "BLOCKED"
                            ? "bg-rose-100 text-rose-800"
                            : t.status === "IN_PROGRESS"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {t.status === "VERIFIED" && <ShieldCheck className="w-3 h-3 inline" />}
                        {t.status === "COMPLETED" && <CheckCircle2 className="w-3 h-3 inline" />}
                        {t.status.replace("_", " ")}
                      </span>

                      {t.taskType && t.taskType !== "STANDARD" && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800 uppercase tracking-wider">
                          {t.taskType.replace("REQUEST_", "REQ: ")}
                        </span>
                      )}

                      {overdue && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-600 text-white uppercase tracking-wider animate-pulse flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 inline" />
                          OVERDUE
                        </span>
                      )}

                      <span className="text-xs text-slate-500 font-medium flex items-center gap-1">
                        <Building className="w-3 h-3 text-slate-400" />
                        {t.project?.name || "General"}
                      </span>
                    </div>

                    {/* Title & Description */}
                    <h3 className="font-bold text-slate-900 text-base leading-snug">{t.title}</h3>
                    {t.description && (
                      <p className="text-xs text-slate-600 line-clamp-2">{t.description}</p>
                    )}

                    {/* Metadata strip: Assigned by, Assignee, Dates, Verification */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 pt-1">
                      {t.creator && (
                        <span className="flex items-center gap-1">
                          <span className="text-slate-400">By:</span>
                          <span className="font-semibold text-slate-700">{t.creator.name}</span>
                          <span className="text-[10px] text-slate-400">({t.creator.role})</span>
                        </span>
                      )}

                      {(t.groupedAssignees?.length > 0 || t.assignee) ? (
                        <span className="flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span className="text-slate-400">To:</span>
                          <span className="font-semibold text-slate-800">
                            {t.groupedAssignees?.length > 0 ? t.groupedAssignees.join(", ") : t.assignee?.name}
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">Unassigned</span>
                      )}

                      {t.dueAt && (
                        <span
                          className={`flex items-center gap-1 font-mono text-[11px] ${
                            overdue ? "text-rose-600 font-bold" : ""
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>Due: {formatDate(t.dueAt)}</span>
                        </span>
                      )}

                      {t.completedAt && (
                        <span className="flex items-center gap-1 text-emerald-700 font-medium text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Done: {formatDate(t.completedAt)}</span>
                          {t.completedBy && <span>by {t.completedBy.name}</span>}
                        </span>
                      )}

                      {t.verifiedAt && (
                        <span className="flex items-center gap-1 text-indigo-700 font-medium text-[11px]">
                          <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Verified: {formatDate(t.verifiedAt)}</span>
                          {t.verifiedBy && <span>by {t.verifiedBy.name}</span>}
                        </span>
                      )}

                      {t.reminderAt && !["COMPLETED", "VERIFIED", "CANCELLED", "ARCHIVED"].includes(t.status) && (
                        <span className="flex items-center gap-1 text-amber-700 text-[11px] font-medium">
                          <Clock className="w-3.5 h-3.5 text-amber-500" />
                          <span>
                            Auto Reminder: {normalizePriority(t.priority) === "CRITICAL" ? "Every 3h" : normalizePriority(t.priority) === "GENERAL" ? "2x/day" : "3x/day"} (Next: {formatDate(t.reminderAt)})
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions Right Side */}
                  <div className="shrink-0 flex flex-wrap items-center gap-2 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
                    {/* Status Update Button */}
                    {canWriteTasks && (
                      <button
                        onClick={() => {
                          setStatusTask(t);
                          setNewStatus(
                            t.status === "TODO"
                              ? "IN_PROGRESS"
                              : t.status === "IN_PROGRESS"
                              ? "COMPLETED"
                              : t.status === "COMPLETED"
                              ? "VERIFIED"
                              : "COMPLETED"
                          );
                          setShowStatusModal(true);
                        }}
                        className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-lg shadow-sm transition"
                      >
                        Status
                      </button>
                    )}

                    {/* Commit-style history with photos */}
                    <button
                      onClick={() => setTimelineTask(t)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-xs transition"
                      title="Task history, progress updates & photos"
                    >
                      <GitCommitHorizontal className="w-3.5 h-3.5" />
                      <span>History</span>
                    </button>

                    {/* Photographs & Attachments */}
                    <button
                      onClick={() => {
                        setActiveTaskForAttachments(t);
                        setShowAttachmentsModal(true);
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                      title="Photographs & Attachments"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>

                    {/* Edit Task (Creator only) */}
                    {canWriteTasks && (currentUser?.id || currentUser?.userId) && (t.createdByUserId === (currentUser?.id || currentUser?.userId) || t.creator?.id === (currentUser?.id || currentUser?.userId)) && (
                      <button
                        onClick={() => handleOpenEdit(t)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                        title="Edit Task Details"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}

                    {/* Delete Task (Creator only) */}
                    {canWriteTasks && (currentUser?.id || currentUser?.userId) && (t.createdByUserId === (currentUser?.id || currentUser?.userId) || t.creator?.id === (currentUser?.id || currentUser?.userId)) && (
                      <button
                        onClick={() => handleDeleteTask(t.id, t.title)}
                        title="Delete Task"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <TablePagination
                currentPage={tasksPagination.currentPage}
                totalPages={tasksPagination.totalPages}
                totalItems={tasksPagination.filteredCount}
                totalUnfiltered={tasksPagination.totalRecords}
                pageSize={tasksPagination.pageSize}
                startItem={tasksPagination.startItem}
                endItem={tasksPagination.endItem}
                onPageChange={tasksPagination.setCurrentPage}
                itemLabel="tasks"
              />
            </div>
          </div>
        )}

        {/* Modal: Create Task */}
        {showCreateModal && canWriteTasks && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in">
              <div className="flex items-center justify-between p-5 pb-4 border-b border-slate-100 shrink-0 bg-white">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <CheckSquare className="w-5 h-5 text-amber-500" />
                  <span>Create Site Task</span>
                </div>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form id="create-task-modal-form" onSubmit={(e) => handleCreateTask(e, false)} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                {createModalSuccessNotice && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs text-emerald-900 font-semibold animate-in fade-in">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate">{createModalSuccessNotice}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreateModalSuccessNotice(null)}
                      className="p-1 text-emerald-600 hover:text-emerald-800 rounded cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Target Project
                  </label>
                  <SearchableSelect
                    options={[
                      ...availableProjects.map((p: any) => ({
                        value: p.id,
                        label: p.name,
                        badge: p.code || undefined,
                        subLabel: p.site?.name || p.siteName || undefined,
                      })),
                      {
                        value: "OTHER",
                        label: "Other / General Operations",
                        subLabel: availableProjects.length === 0 ? "Default Site" : "Not site-specific",
                      },
                    ]}
                    value={projectId || (availableProjects.length > 0 ? availableProjects[0].id : "OTHER")}
                    onChange={(val) => setProjectId(val)}
                    searchPlaceholder="Search project by name or code..."
                  />
                  {availableProjects.length === 0 ? (
                    <p className="mt-1 text-[11px] text-slate-500">
                      No project-specific site assigned. Task will be logged under General Site Operations.
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-400">
                      Select specific project or choose &apos;Other / General Operations&apos; for unlinked tasks.
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 uppercase">
                      {isBulkTaskMode ? "Task Titles & Descriptions (Batch Mode)" : "Task Title"}
                    </label>
                    <button
                      type="button"
                      onClick={handleToggleBulkMode}
                      className="text-[11px] font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1 cursor-pointer transition"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{isBulkTaskMode ? "Switch to Single Task" : "+ Add Multiple Tasks at once"}</span>
                    </button>
                  </div>

                  {!isBulkTaskMode ? (
                    <input
                      type="text"
                      required
                      placeholder="e.g. Tie rebar on 6th floor columns / Submit electrical drawings"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                    />
                  ) : (
                    <div className="space-y-3">
                      <p className="text-[11px] text-slate-500">
                        Add multiple tasks. Each task has its own title and description & specifications note.
                      </p>
                      {bulkTasks.map((item, idx) => (
                        <div
                          key={idx}
                          className="p-3 bg-slate-50/90 border border-slate-200 rounded-xl space-y-2.5 relative"
                        >
                          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/70">
                            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                              <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-black inline-flex items-center justify-center">
                                {idx + 1}
                              </span>
                              <span>Task #{idx + 1}</span>
                            </span>
                            {bulkTasks.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setBulkTasks((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1 px-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer transition text-xs flex items-center gap-1"
                                title="Remove this task row"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span className="text-[11px] font-medium">Remove</span>
                              </button>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                              Task Title #{idx + 1} *
                            </label>
                            <input
                              type="text"
                              required={idx === 0}
                              placeholder={idx === 0 ? "e.g. Tie rebar on 6th floor columns" : `Task ${idx + 1} title...`}
                              value={item.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBulkTasks((prev) => {
                                  const next = [...prev];
                                  next[idx] = { ...next[idx], title: val };
                                  return next;
                                });
                              }}
                              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-sm focus:border-amber-400 focus:ring-1 focus:ring-amber-400"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                              Description & Specifications #{idx + 1} (Optional)
                            </label>
                            <textarea
                              rows={2}
                              placeholder={idx === 0 ? "Execution details, materials required, and safety instructions for task #1..." : `Execution details, materials required, and safety instructions for task #${idx + 1}...`}
                              value={item.description}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBulkTasks((prev) => {
                                  const next = [...prev];
                                  next[idx] = { ...next[idx], description: val };
                                  return next;
                                });
                              }}
                              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-sm focus:border-amber-400 focus:ring-1 focus:ring-amber-400"
                            />
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => setBulkTasks((prev) => [...prev, { title: "", description: "" }])}
                        className="text-xs font-bold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ Add another task row (Title & Description)</span>
                      </button>
                    </div>
                  )}
                </div>

                {!isBulkTaskMode && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Description & Specifications
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Provide execution details, materials required, and safety instructions..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Assign To Employee(s) <span className="text-rose-500">*</span>
                  </label>
                  <SearchableMultiSelect
                    options={(Array.isArray(employees) ? employees : []).map((emp) => ({
                      value: emp.id,
                      label: emp.name,
                      badge: emp.role,
                    }))}
                    values={assigneeUserIds}
                    onChange={setAssigneeUserIds}
                    placeholder="Select one or more employees..."
                    searchPlaceholder="Search employee name or role..."
                    unassignedLabel="Select employee(s) (Required)"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Priority
                    </label>
                    <SearchableSelect
                      options={TASK_PRIORITY_OPTIONS}
                      value={priority}
                      onChange={(v) => setPriority(v as any)}
                      placeholder="Select Priority..."
                      searchPlaceholder="Search priority..."
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={dueAt}
                    onChange={(e) => setDueAt(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                  />
                </div>

                {/* Auto-reminder schedule info */}
                <div className="p-3 bg-amber-50/90 border border-amber-200/80 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">{getAutoReminderMessage(priority)}</span>
                    <p className="text-[11px] text-amber-800/80 mt-0.5">
                      Recurring notifications are automatically dispatched until the task is marked completed or verified.
                    </p>
                  </div>
                </div>

                {/* Attachments: Photo, Video, PDF */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Attachments (Photo, Video, PDF) — Optional
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition">
                    <Camera className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Upload Photo, Video or PDF</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) {
                          setCreateAttachments((prev) => [...prev, ...files]);
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {createAttachments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {createAttachments.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                        >
                          <span className="truncate text-slate-700 font-medium">{file.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCreateAttachments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-600 shrink-0"
                            title="Remove file"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </form>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting || (assigneeUserIds.length === 0 && !assigneeUserId) || (isBulkTaskMode ? bulkTasks.every((t) => !t.title.trim()) : !title.trim())}
                  onClick={() => handleCreateTask(undefined, true)}
                  className="px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-lg transition disabled:opacity-50 cursor-pointer shadow-2xs"
                  title="Creates this task and keeps project, assignees, and date pre-filled for your next task"
                >
                  Create & Add Another
                </button>
                <button
                  type="submit"
                  form="create-task-modal-form"
                  disabled={submitting || (assigneeUserIds.length === 0 && !assigneeUserId) || (isBulkTaskMode ? bulkTasks.every((t) => !t.title.trim()) : !title.trim())}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 transition cursor-pointer"
                >
                  {submitting
                    ? "Creating..."
                    : assigneeUserIds.length > 1
                    ? `Create & Assign to ${assigneeUserIds.length} Employees`
                    : isBulkTaskMode && bulkTasks.filter((t) => t.title.trim()).length > 1
                    ? `Create ${bulkTasks.filter((t) => t.title.trim()).length} Tasks`
                    : "Create Task"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Edit Task */}
        {showEditModal && editingTask && canWriteTasks && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in">
              <div className="flex items-center justify-between p-5 pb-4 border-b border-slate-100 shrink-0 bg-white">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <Edit2 className="w-5 h-5 text-amber-500" />
                  <span>Edit Task</span>
                </div>
                <button
                  onClick={() => setShowEditModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form id="edit-task-modal-form" onSubmit={handleSaveEdit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Task Title
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Description & Specifications
                  </label>
                  <textarea
                    rows={3}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Priority
                    </label>
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium"
                    >
                      {TASK_PRIORITY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Assignee
                    </label>
                    <select
                      value={editAssigneeUserId}
                      onChange={(e) => setEditAssigneeUserId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium"
                    >
                      <option value="">Unassigned</option>
                      {(Array.isArray(employees) ? employees : []).map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.role})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={editDueAt}
                    onChange={(e) => setEditDueAt(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                  />
                </div>

                {/* Auto-reminder schedule info */}
                <div className="p-3 bg-amber-50/90 border border-amber-200/80 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">{getAutoReminderMessage(editPriority)}</span>
                    <p className="text-[11px] text-amber-800/80 mt-0.5">
                      Recurring notifications are automatically dispatched until the task is marked completed or verified.
                    </p>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-800 uppercase tracking-wide">
                      Reason for Change (Mandatory) <span className="text-rose-600 font-extrabold">*</span>
                    </label>
                    <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-300 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                      Required
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Due date extension granted by structural consultant"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    className={`w-full bg-slate-50 border rounded-lg p-2.5 text-sm outline-none transition ${
                      !editReason.trim()
                        ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
                        : "border-slate-200 focus:border-amber-400 focus:bg-white focus:ring-2 focus:ring-amber-200"
                    }`}
                  />
                  {!editReason.trim() ? (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <span>⚠️ Reason for change is mandatory. You must state why this task is being modified.</span>
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-1">
                      Reason will be permanently recorded in the system audit log.
                    </p>
                  )}
                </div>

                {/* Attachments: Photo, Video, PDF */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Attachments (Photo, Video, PDF) — Optional
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition">
                    <Camera className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Upload Photo, Video or PDF</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) {
                          setCreateAttachments((prev) => [...prev, ...files]);
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {createAttachments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {createAttachments.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                        >
                          <span className="truncate text-slate-700 font-medium">{file.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCreateAttachments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-600 shrink-0"
                            title="Remove file"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </form>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="edit-task-modal-form"
                  disabled={submitting || !editReason.trim()}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 transition cursor-pointer"
                >
                  {submitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Update Status */}
        {showStatusModal && statusTask && canWriteTasks && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <CheckSquare className="w-5 h-5 text-amber-500" />
                  <span>Update Task Progress</span>
                </div>
                <button
                  onClick={() => setShowStatusModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs mb-4">
                Task: <span className="font-bold text-slate-900">{statusTask.title}</span>
              </div>

              <form onSubmit={handleUpdateStatus} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Select New Status
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium"
                  >
                    <option value="TODO">To Do</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="BLOCKED">Blocked (Needs Help)</option>
                    <option value="COMPLETED">Completed (Waiting for Review)</option>
                    <option value="VERIFIED">Verified (Approved)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Progress Note / Verification Comment
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Shuttering complete, inspection approved by site engineer"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                  />
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowStatusModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm disabled:opacity-50"
                  >
                    {submitting ? "Updating..." : "Save Progress"}
                  </button>
                </div>
                {/* Attachments: Photo, Video, PDF */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Attachments (Photo, Video, PDF) — Optional
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition">
                    <Camera className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Upload Photo, Video or PDF</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) {
                          setCreateAttachments((prev) => [...prev, ...files]);
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {createAttachments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {createAttachments.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                        >
                          <span className="truncate text-slate-700 font-medium">{file.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCreateAttachments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-600 shrink-0"
                            title="Remove file"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </form>
            </div>
          </div>
        )}

        {/* Modal: Task Comments, Follow-up Questions & Assistance Requests */}
        {showCommentsModal && activeTaskForComments && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-amber-500" />
                  <span>Task Discussion & Assistance Requests</span>
                </div>
                <button
                  onClick={() => setShowCommentsModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs mb-3">
                <div className="font-bold text-slate-900">{activeTaskForComments.title}</div>
                <div className="text-slate-500 mt-0.5">Project: {activeTaskForComments.project?.name}</div>
              </div>

              {/* Comments Stream */}
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-[180px] max-h-[350px]">
                {commentsLoading ? (
                  <div className="text-center py-6 text-xs text-slate-400">Loading discussion...</div>
                ) : comments.length === 0 ? (
                  <div className="text-center py-8 text-slate-400 text-xs">
                    No comments or requests yet. Post a question or note below.
                  </div>
                ) : (
                  (Array.isArray(comments) ? comments : []).map((c) => (
                    <div
                      key={c.id}
                      className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                        c.type === "ASSISTANCE_REQUEST"
                          ? "bg-rose-50 border-rose-200 text-rose-950"
                          : c.type === "QUESTION"
                          ? "bg-amber-50 border-amber-200 text-amber-950"
                          : "bg-slate-50 border-slate-200 text-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{c.user?.name || "User"}</span>
                          <span className="text-[10px] text-slate-500">({c.user?.role || "Team"})</span>
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                              c.type === "ASSISTANCE_REQUEST"
                                ? "bg-rose-200 text-rose-900"
                                : c.type === "QUESTION"
                                ? "bg-amber-200 text-amber-900"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {c.type === "ASSISTANCE_REQUEST"
                              ? "Need Assistance"
                              : c.type === "QUESTION"
                              ? "Question"
                              : "Note"}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400">{formatDate(c.createdAt)}</span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{c.content}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Post comment input */}
              {commentError && (
                <div className="mt-2 p-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center justify-between gap-2">
                  <span>{commentError}</span>
                  <button type="button" onClick={() => setCommentError(null)} className="text-rose-600 hover:text-rose-800 p-0.5 shrink-0">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <form onSubmit={handleAddComment} className="pt-3 border-t border-slate-100 mt-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600">Type:</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { id: "COMMENT", label: "Note / Update" },
                      { id: "QUESTION", label: "Follow-up Question" },
                      { id: "ASSISTANCE_REQUEST", label: "Request Assistance" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setNewCommentType(t.id as any)}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold transition ${
                          newCommentType === t.id
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    required
                    placeholder="Type a comment, question or assistance request..."
                    value={newCommentContent}
                    onChange={(e) => setNewCommentContent(e.target.value)}
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    type="submit"
                    disabled={commentSubmitting}
                    className="self-end px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </div>
                {/* Attachments: Photo, Video, PDF */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Attachments (Photo, Video, PDF) — Optional
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition">
                    <Camera className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Upload Photo, Video or PDF</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) {
                          setCreateAttachments((prev) => [...prev, ...files]);
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {createAttachments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {createAttachments.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                        >
                          <span className="truncate text-slate-700 font-medium">{file.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCreateAttachments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-600 shrink-0"
                            title="Remove file"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </form>
            </div>
          </div>
        )}

        {/* Modal: Photographs & Attachments */}
        {showAttachmentsModal && activeTaskForAttachments && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <Paperclip className="w-5 h-5 text-amber-500" />
                  <span>Task Photographs & Documents</span>
                </div>
                <button
                  onClick={() => setShowAttachmentsModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs mb-4">
                Task: <span className="font-bold text-slate-900">{activeTaskForAttachments.title}</span>
              </div>

              <div className="flex-1 overflow-y-auto">
                <AttachmentManager
                  entityType="TASK"
                  entityId={activeTaskForAttachments.id}
                  projectId={activeTaskForAttachments.projectId}
                  title="Task Attachments"
                  allowUpload={true}
                  categoryDefault="PHOTO"
                />
              </div>
            </div>
          </div>
        )}

        {timelineTask && (
          <TaskTimeline
            task={timelineTask}
            canWrite={canWriteTasks}
            employees={employees}
            onClose={() => {
              setTimelineTask(null);
              if (window.location.search.includes("task=")) window.history.replaceState(null, "", "/tasks");
            }}
            onChanged={loadData}
          />
        )}

        {/* Modal: Confirm Task Delete */}
        {pendingDeleteTask && (
          <div
            className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
            onClick={() => setPendingDeleteTask(null)}
          >
            <div
              className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto space-y-3 animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="font-bold text-slate-900 text-base">Delete Task?</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to delete task <strong className="text-slate-900">{pendingDeleteTask.title}</strong>?
              </p>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPendingDeleteTask(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingTask}
                  onClick={executeDeleteTask}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-lg disabled:opacity-50"
                >
                  {deletingTask ? "Deleting..." : "Delete Task"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Audit History */}
        {auditTarget && (
          <AuditHistoryModal
            entityType="TASK"
            entityId={auditTarget.id}
            title={`Change History: ${auditTarget.title}`}
            onClose={() => setAuditTarget(null)}
          />
        )}
      </div>
    </Shell>
  );
}
