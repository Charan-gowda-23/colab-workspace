'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

type UserRole = 'student' | 'professional';
type WorkMode = 'single' | 'group';
type GroupPosition = 'leader' | 'member' | 'solo';

interface UserProfile {
  name: string;
  email: string;
  role: UserRole;
  mode: WorkMode;
  position: GroupPosition;
  projectTitle: string;
  teamMembers: string[];
  joinedShareCode?: string;
}

interface TaskItem {
  id: string;
  title: string;
  tag: string;
  priority: 'low' | 'medium' | 'high';
  category: 'todo' | 'in_progress' | 'completed';
  assignee?: string;
  lastModifiedBy?: string;
  projectId?: string;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  shareCode: string;
  leaderEmail: string;
  members: string[];
}

interface SubmissionItem {
  id: string;
  title: string;
  repoUrl: string;
  submittedBy: string;
  status: 'Under Review' | 'Needs Revision' | 'Approved';
  feedback?: string;
  grade?: string;
  reviewedBy?: string;
  projectId: string;
}

interface ChatMessage {
  id: string;
  sender: string;
  role: string;
  text: string;
  time: string;
}

let socket: Socket | null = null;
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5001';

export default function ColabWorkspaceApp() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authStep, setAuthStep] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  // Sign-In / Sign-Up Form State
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authPassword, setAuthPassword] = useState<string>('');
  const [authName, setAuthName] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [selectedMode, setSelectedMode] = useState<WorkMode>('single');
  const [selectedGroupPosition, setSelectedGroupPosition] = useState<GroupPosition>('leader');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [initialProjectTitle, setInitialProjectTitle] = useState<string>('');
  const [teamMembersInput, setTeamMembersInput] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');

  // Navigation & Project State
  const [activeTab, setActiveTab] = useState<'tasks' | 'submissions' | 'projects' | 'network' | 'overview'>('tasks');
  const [projects, setProjects] = useState<Project[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string>('proj-1');

  // Tasks & Filter State
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedPriorityFilter, setSelectedPriorityFilter] = useState<string>('all');
  const [selectedAssigneeFilter, setSelectedAssigneeFilter] = useState<string>('all');

  // Modals State
  const [isTaskModalOpen, setIsTaskModalOpen] = useState<boolean>(false);
  const [targetColumn, setTargetColumn] = useState<'todo' | 'in_progress' | 'completed'>('todo');
  const [newTaskTitle, setNewTaskTitle] = useState<string>('');
  const [newTaskTag, setNewTaskTag] = useState<string>('');
  const [newTaskAssignee, setNewTaskAssignee] = useState<string>('');
  const [newTaskPriority, setNewTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  // AI Modal State
  const [isAiModalOpen, setIsAiModalOpen] = useState<boolean>(false);
  const [aiGoalInput, setAiGoalInput] = useState<string>('');
  const [isGeneratingAi, setIsGeneratingAi] = useState<boolean>(false);

  // Submissions & Review Modal State
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [isSubmissionModalOpen, setIsSubmissionModalOpen] = useState<boolean>(false);
  const [submissionTitle, setSubmissionTitle] = useState<string>('');
  const [submissionRepoUrl, setSubmissionRepoUrl] = useState<string>('');
  const [reviewingSubmission, setReviewingSubmission] = useState<SubmissionItem | null>(null);
  const [mentorFeedbackInput, setMentorFeedbackInput] = useState<string>('');
  const [mentorGradeInput, setMentorGradeInput] = useState<string>('A+');
  const [mentorStatusInput, setMentorStatusInput] = useState<'Under Review' | 'Needs Revision' | 'Approved'>('Approved');

  // Report Modal State
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);

  // Chat State
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState<string>('');

  // Live Video/Audio Huddle State
  const [isInHuddle, setIsInHuddle] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isVideoOff, setIsVideoOff] = useState<boolean>(false);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // 1. Initial Load & Database Synchronization
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/projects`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setProjects(data);
          setCurrentProjectId(data[0].id);
        }
      })
      .catch(() => {});

    fetch(`${BACKEND_URL}/api/tasks`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setTasks(data);
          localStorage.setItem('colab_tasks', JSON.stringify(data));
        } else {
          const savedTasks = localStorage.getItem('colab_tasks');
          if (savedTasks) setTasks(JSON.parse(savedTasks));
        }
      })
      .catch(() => {
        const savedTasks = localStorage.getItem('colab_tasks');
        if (savedTasks) setTasks(JSON.parse(savedTasks));
      });

    fetch(`${BACKEND_URL}/api/submissions`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) setSubmissions(data);
      })
      .catch(() => {});

    fetch(`${BACKEND_URL}/api/messages`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) setChatMessages(data);
      })
      .catch(() => {});

    const savedProfile = localStorage.getItem('colab_user_profile');
    if (savedProfile) {
      const parsed = JSON.parse(savedProfile);
      setProfile(parsed);
      setNewTaskAssignee(parsed.name || '');
      setAuthStep(0);
    } else {
      setAuthStep(1);
    }

    setIsLoading(false);
  }, []);

  // 2. Real-Time Socket.io Connection
  useEffect(() => {
    if (profile && authStep === 0) {
      socket = io(BACKEND_URL, {
        autoConnect: true,
        transports: ['websocket', 'polling'],
      });

      socket.on('projects_updated', (updatedProjects: Project[]) => {
        setProjects(updatedProjects);
      });

      socket.on('chat_message', (msg: ChatMessage) => {
        setChatMessages((prev) => [...prev, msg]);
      });

      socket.on('chat_message_deleted', (msgId: string) => {
        setChatMessages((prev) => prev.filter((m) => m.id !== msgId));
      });

      socket.on('task_created_sync', (task: TaskItem) => {
        setTasks((prev) => {
          const updated = [task, ...prev.filter((t) => t.id !== task.id)];
          localStorage.setItem('colab_tasks', JSON.stringify(updated));
          return updated;
        });
      });

      socket.on('task_moved_sync', ({ id, category, modifiedBy }: { id: string; category: TaskItem['category']; modifiedBy: string }) => {
        setTasks((prev) => {
          const updated = prev.map((t) => (t.id === id ? { ...t, category, lastModifiedBy: modifiedBy } : t));
          localStorage.setItem('colab_tasks', JSON.stringify(updated));
          return updated;
        });
      });

      socket.on('task_deleted_sync', (id: string) => {
        setTasks((prev) => {
          const updated = prev.filter((t) => t.id !== id);
          localStorage.setItem('colab_tasks', JSON.stringify(updated));
          return updated;
        });
      });

      socket.on('submission_created_sync', (newSub: SubmissionItem) => {
        setSubmissions((prev) => [newSub, ...prev.filter((s) => s.id !== newSub.id)]);
      });

      socket.on('submission_reviewed_sync', (updatedSub: SubmissionItem) => {
        setSubmissions((prev) => prev.map((s) => (s.id === updatedSub.id ? updatedSub : s)));
      });
    }

    return () => {
      if (socket) socket.disconnect();
    };
  }, [profile, authStep]);

  // Video / Audio Huddle Handlers
  const startHuddle = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setIsInHuddle(true);
      if (socket && socket.connected) {
        socket.emit('join_huddle', { room: currentProjectId, userName: profile?.name || 'Charan' });
      }
    } catch {
      alert('Camera and microphone access required to start live huddle.');
    }
  };

  const endHuddle = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setIsInHuddle(false);
    if (socket && socket.connected) {
      socket.emit('leave_huddle', { room: currentProjectId });
    }
  };

  const toggleMute = () => {
    if (streamRef.current) {
      const audioTrack = streamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  const toggleVideo = () => {
    if (streamRef.current) {
      const videoTrack = streamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOff(!videoTrack.enabled);
      }
    }
  };

  // Auth Handlers
  const handleSignInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (!authEmail || !authPassword) {
      setAuthError('Please fill in both email and password.');
      return;
    }

    const defaultUser: UserProfile = {
      email: authEmail,
      name: authName || authEmail.split('@')[0],
      role: selectedRole,
      mode: 'single',
      position: 'solo',
      projectTitle: 'Main Workspace',
      teamMembers: [],
    };
    localStorage.setItem('colab_user_profile', JSON.stringify(defaultUser));
    setProfile(defaultUser);
    setNewTaskAssignee(defaultUser.name);
    setAuthStep(0);
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (!authEmail || !authPassword || !authName) {
      setAuthError('Please complete all required fields.');
      return;
    }

    let position: GroupPosition = selectedMode === 'single' ? 'solo' : selectedGroupPosition;
    let assignedProjectTitle = initialProjectTitle || `${authName}'s Workspace`;
    let teamMembersList: string[] = [];

    if (selectedMode === 'group' && selectedGroupPosition === 'member') {
      if (!joinCodeInput.trim()) {
        setAuthError('Please enter the Share Code.');
        return;
      }

      try {
        const response = await fetch(`${BACKEND_URL}/api/projects/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shareCode: joinCodeInput.trim(),
            memberName: authName,
          }),
        });

        const result = await response.json();
        if (!response.ok) {
          setAuthError(result.error || 'Invalid share code');
          return;
        }

        assignedProjectTitle = result.project.name;
        setCurrentProjectId(result.project.id);
      } catch {
        setAuthError('Could not connect to backend server. Make sure the backend service is active.');
        return;
      }
    } else if (selectedMode === 'group' && selectedGroupPosition === 'leader') {
      teamMembersList = teamMembersInput
        .split(',')
        .map((m) => m.trim())
        .filter((m) => m.length > 0);

      const generatedCode = `WS-${Math.floor(1000 + Math.random() * 9000)}`;

      try {
        const res = await fetch(`${BACKEND_URL}/api/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: assignedProjectTitle,
            description: 'Team project workspace',
            shareCode: generatedCode,
            leaderEmail: authEmail,
            leaderName: authName,
            members: teamMembersList,
          }),
        });

        const createdProj = await res.json();
        if (createdProj && createdProj.id) {
          setCurrentProjectId(createdProj.id);
        }
      } catch {}
    }

    const userProfile: UserProfile = {
      email: authEmail,
      name: authName,
      role: selectedRole,
      mode: selectedMode,
      position: position,
      projectTitle: assignedProjectTitle,
      teamMembers: teamMembersList,
      joinedShareCode: joinCodeInput.trim().toUpperCase() || undefined,
    };

    localStorage.setItem('colab_user_profile', JSON.stringify(userProfile));
    setProfile(userProfile);
    setNewTaskAssignee(userProfile.name);
    setAuthStep(0);
  };

  const handleLogout = () => {
    endHuddle();
    localStorage.removeItem('colab_user_profile');
    setProfile(null);
    setAuthStep(1);
    setAuthMode('signin');
    setAuthPassword('');
    setAuthError('');
  };

  // Drag & Drop Handlers
  const onDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData('text/plain', id);
    setDraggedTaskId(id);
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const onDrop = (e: React.DragEvent, targetCategory: 'todo' | 'in_progress' | 'completed') => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || draggedTaskId;
    if (!id || !profile) return;

    const modifierTag = `${profile.name} (${profile.position === 'leader' ? 'Leader' : profile.position === 'member' ? 'Member' : 'Solo'})`;

    setTasks((prev) => {
      const updated = prev.map((t) =>
        t.id === id ? { ...t, category: targetCategory, lastModifiedBy: modifierTag } : t
      );
      localStorage.setItem('colab_tasks', JSON.stringify(updated));
      return updated;
    });
    setDraggedTaskId(null);

    if (socket && socket.connected) {
      socket.emit('task_moved', {
        id,
        category: targetCategory,
        modifiedBy: modifierTag,
      });
    }

    fetch(`${BACKEND_URL}/api/tasks/${id}/move`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: targetCategory, modifiedBy: modifierTag }),
    }).catch(() => {});
  };

  // Task Creation & Edit Handlers
  const openTaskModal = (column: 'todo' | 'in_progress' | 'completed') => {
    setTargetColumn(column);
    setNewTaskAssignee(profile?.name || '');
    setIsTaskModalOpen(true);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || !profile) return;

    const finalAssignee = newTaskAssignee.trim() || profile.name || 'Unassigned';

    const localId = `task-${Date.now()}`;
    const newTask: TaskItem = {
      id: localId,
      title: newTaskTitle.trim(),
      tag: newTaskTag.trim() || 'General',
      priority: newTaskPriority,
      category: targetColumn,
      assignee: finalAssignee,
      lastModifiedBy: `${profile.name} (${profile.position})`,
      projectId: currentProjectId,
    };

    setTasks((prev) => {
      const updated = [newTask, ...prev];
      localStorage.setItem('colab_tasks', JSON.stringify(updated));
      return updated;
    });

    if (socket && socket.connected) {
      socket.emit('task_created', newTask);
    }

    fetch(`${BACKEND_URL}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newTask),
    })
      .then((res) => res.json())
      .then((dbTask) => {
        if (dbTask && dbTask.id) {
          setTasks((prev) => {
            const updated = prev.map((t) => (t.id === localId ? dbTask : t));
            localStorage.setItem('colab_tasks', JSON.stringify(updated));
            return updated;
          });
        }
      })
      .catch(() => {});

    setNewTaskTitle('');
    setNewTaskTag('');
    setIsTaskModalOpen(false);
  };

  const handleGenerateAiTasks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiGoalInput.trim() || !profile) return;

    setIsGeneratingAi(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/ai/breakdown`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: aiGoalInput.trim() }),
      });

      const data = await res.json();
      if (data && Array.isArray(data.tasks)) {
        for (const item of data.tasks) {
          const newTask: TaskItem = {
            id: `task-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            title: item.title,
            tag: item.tag,
            priority: item.priority.toLowerCase() as any,
            category: 'todo',
            assignee: profile.name,
            lastModifiedBy: `${profile.name} (AI Assisted)`,
            projectId: currentProjectId,
          };

          setTasks((prev) => {
            const updated = [newTask, ...prev];
            localStorage.setItem('colab_tasks', JSON.stringify(updated));
            return updated;
          });

          if (socket && socket.connected) {
            socket.emit('task_created', newTask);
          }

          fetch(`${BACKEND_URL}/api/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newTask),
          }).catch(() => {});
        }
      }
    } catch {}

    setIsGeneratingAi(false);
    setAiGoalInput('');
    setIsAiModalOpen(false);
  };

  const handleSaveEditedTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask || !profile) return;

    const modifierTag = `${profile.name} (${profile.position})`;
    const updatedTask = { ...editingTask, lastModifiedBy: modifierTag };

    setTasks((prev) => {
      const updated = prev.map((t) => (t.id === editingTask.id ? updatedTask : t));
      localStorage.setItem('colab_tasks', JSON.stringify(updated));
      return updated;
    });
    setEditingTask(null);
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => {
      const updated = prev.filter((t) => t.id !== id);
      localStorage.setItem('colab_tasks', JSON.stringify(updated));
      return updated;
    });
    if (socket && socket.connected) {
      socket.emit('task_deleted', id);
    }
    fetch(`${BACKEND_URL}/api/tasks/${id}`, { method: 'DELETE' }).catch(() => {});
  };

  // Deliverables & Mentor Review Handlers
  const handleCreateSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submissionTitle.trim() || !submissionRepoUrl.trim() || !profile) return;

    const payload = {
      title: submissionTitle.trim(),
      repoUrl: submissionRepoUrl.trim(),
      submittedBy: `${profile.name} (${profile.email})`,
      projectId: currentProjectId,
    };

    try {
      const res = await fetch(`${BACKEND_URL}/api/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const created = await res.json();
      setSubmissions((prev) => [created, ...prev]);

      if (socket && socket.connected) {
        socket.emit('submission_created', created);
      }
    } catch {}

    setSubmissionTitle('');
    setSubmissionRepoUrl('');
    setIsSubmissionModalOpen(false);
  };

  const openReviewModal = (sub: SubmissionItem) => {
    setReviewingSubmission(sub);
    setMentorFeedbackInput(sub.feedback || '');
    setMentorGradeInput(sub.grade || 'A+');
    setMentorStatusInput(sub.status || 'Approved');
  };

  const handleSaveMentorReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingSubmission || !profile) return;

    const payload = {
      status: mentorStatusInput,
      feedback: mentorFeedbackInput.trim(),
      grade: mentorGradeInput.trim(),
      reviewedBy: `${profile.name} (Professional)`,
    };

    try {
      const res = await fetch(`${BACKEND_URL}/api/submissions/${reviewingSubmission.id}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const updated = await res.json();

      setSubmissions((prev) => prev.map((s) => (s.id === reviewingSubmission.id ? updated : s)));

      if (socket && socket.connected) {
        socket.emit('submission_reviewed', updated);
      }
    } catch {}

    setReviewingSubmission(null);
  };

  // Chat Handlers
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !profile) return;

    const newMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: profile.name,
      role: `${profile.role} • ${profile.position}`,
      text: chatInput.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, newMsg]);

    if (socket && socket.connected) {
      socket.emit('send_message', newMsg);
    }
    setChatInput('');
  };

  const handleDeleteMessage = (msgId: string) => {
    setChatMessages((prev) => prev.filter((m) => m.id !== msgId));
    if (socket && socket.connected) {
      socket.emit('delete_message', msgId);
    }
  };

  const exportTasksToCSV = () => {
    const headers = ['Task ID', 'Title', 'Tag/Specification', 'Priority', 'Column Status', 'Assignee', 'Last Modified By'];
    const rows = tasks.map((t) => [
      `"${t.id}"`,
      `"${(t.title || '').replace(/"/g, '""')}"`,
      `"${t.tag || 'General'}"`,
      `"${t.priority || 'medium'}"`,
      `"${t.category || 'todo'}"`,
      `"${t.assignee || 'Unassigned'}"`,
      `"${t.lastModifiedBy || ''}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `ColabSpace_Tasks_${currentProject?.name || 'Project'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getPriorityStyle = (priority?: string) => {
    const p = (priority || '').toLowerCase();
    switch (p) {
      case 'high': return 'bg-red-500/10 text-red-400 border border-red-500/30';
      case 'medium': return 'bg-amber-500/10 text-amber-400 border border-amber-500/30';
      case 'low': return 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/30';
      default: return 'bg-zinc-800 text-zinc-300 border border-zinc-700';
    }
  };

  const currentProject = projects.find((p) => p.id === currentProjectId) || projects[0];

  const availableMembers = useMemo(() => {
    const set = new Set<string>();
    if (profile?.name) set.add(profile.name);
    if (currentProject?.members && Array.isArray(currentProject.members)) {
      currentProject.members.forEach((m) => { if (m) set.add(m); });
    }
    tasks.forEach((t) => { if (t?.assignee) set.add(t.assignee); });
    return Array.from(set);
  }, [profile, currentProject, tasks]);

  const filteredTasks = useMemo(() => {
    const search = (searchQuery || '').toLowerCase();
    return tasks.filter((task) => {
      if (!task) return false;
      const title = (task.title || '').toLowerCase();
      const tag = (task.tag || '').toLowerCase();
      const assignee = (task.assignee || '').toLowerCase();
      const priority = (task.priority || '').toLowerCase();

      const matchesSearch = title.includes(search) || tag.includes(search) || assignee.includes(search);
      const matchesPriority = selectedPriorityFilter === 'all' || priority === selectedPriorityFilter.toLowerCase();
      const matchesAssignee = selectedAssigneeFilter === 'all' || task.assignee === selectedAssigneeFilter;

      return matchesSearch && matchesPriority && matchesAssignee;
    });
  }, [tasks, searchQuery, selectedPriorityFilter, selectedAssigneeFilter]);

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t && t.category === 'completed').length;
  const inProgressTasks = tasks.filter((t) => t && t.category === 'in_progress').length;
  const todoTasks = tasks.filter((t) => t && t.category === 'todo').length;
  const completionPercentage = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  const assigneeBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    tasks.forEach((t) => {
      if (t) {
        const name = t.assignee || 'Unassigned';
        map[name] = (map[name] || 0) + 1;
      }
    });
    return Object.entries(map).map(([name, count]) => ({
      name,
      count,
      percent: totalTasks === 0 ? 0 : Math.round((count / totalTasks) * 100),
    }));
  }, [tasks, totalTasks]);

  if (isLoading) return null;

  return (
    <main className="min-h-screen bg-[#090a0f] text-zinc-100 flex font-sans selection:bg-indigo-500 selection:text-white">
      {/* Interior Dashboard */}
      {profile && authStep === 0 && (
        <div className="flex w-full min-h-screen relative">
          {/* Mobile Overlay */}
          {isMobileMenuOpen && (
            <div 
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm z-30 md:hidden"
            />
          )}

          {/* Sidebar */}
          <aside className={`fixed md:static inset-y-0 left-0 z-40 w-64 border-r border-zinc-800/80 bg-[#0d0e15] p-5 flex flex-col justify-between transition-transform duration-300 ease-in-out ${
            isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          }`}>
            <div className="space-y-6">
              <div className="flex items-center justify-between px-2">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-600/30">
                    CS
                  </div>
                  <div>
                    <h1 className="font-bold text-base text-white tracking-tight leading-none">ColabSpace</h1>
                    <span className="text-[10px] text-zinc-500 font-medium">Workspace Engine</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="md:hidden text-zinc-400 hover:text-white p-1 text-sm font-bold"
                >
                  ✕
                </button>
              </div>

              <nav className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => { setActiveTab('tasks'); setIsMobileMenuOpen(false); }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    activeTab === 'tasks' ? 'bg-zinc-800 text-white shadow-inner' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span>📋</span> Task Board
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-zinc-700/50 text-zinc-300">
                    {tasks.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setActiveTab('submissions'); setIsMobileMenuOpen(false); }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    activeTab === 'submissions' ? 'bg-zinc-800 text-white shadow-inner' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span>🚀</span> Deliverables & Reviews
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-zinc-700/50 text-zinc-300">
                    {submissions.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setActiveTab('projects'); setIsMobileMenuOpen(false); }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    activeTab === 'projects' ? 'bg-zinc-800 text-white shadow-inner' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span>📁</span> Projects Hub
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-zinc-700/50 text-zinc-300">
                    {projects.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setActiveTab('network'); setIsMobileMenuOpen(false); }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    activeTab === 'network' ? 'bg-zinc-800 text-white shadow-inner' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span>💬</span> Team Room & Calls
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400">
                    Live
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setActiveTab('overview'); setIsMobileMenuOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    activeTab === 'overview' ? 'bg-zinc-800 text-white shadow-inner' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <span>📊</span> Analytics & Health
                </button>
              </nav>
            </div>

            {/* Profile Footer */}
            <div className="border-t border-zinc-800/80 pt-4 space-y-3">
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800/60 space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-zinc-200 truncate">{profile.name}</p>
                  <span className="text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-500/30 capitalize">
                    {profile.role}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 truncate">{profile.email}</p>

                <div className="pt-1.5 border-t border-zinc-800/60 flex items-center justify-between text-[10px] text-zinc-400">
                  <span>Position:</span>
                  <span className="capitalize text-zinc-200 font-medium">{profile.position}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors"
              >
                <span>🚪</span> Sign Out
              </button>
            </div>
          </aside>

          {/* Main Work Area */}
          <div className="flex-1 flex flex-col bg-[#090a0f] overflow-y-auto">
            {/* Workspace Bar */}
            <header className="h-16 border-b border-zinc-800/80 px-4 md:px-8 flex items-center justify-between bg-[#0d0e15]/60 backdrop-blur-md sticky top-0 z-10">
              <div className="flex items-center gap-3 md:gap-4">
                {/* Mobile Menu Button */}
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(true)}
                  className="md:hidden p-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white"
                  aria-label="Open menu"
                >
                  ☰
                </button>

                <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold hidden sm:inline">Workspace:</span>
                <select
                  value={currentProjectId}
                  onChange={(e) => setCurrentProjectId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-zinc-800 border border-zinc-700 text-xs font-semibold text-white focus:outline-none focus:border-indigo-500 max-w-[140px] sm:max-w-none truncate"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1 rounded-xl bg-zinc-800/80 border border-zinc-700">
                  <span className="text-[10px] text-zinc-400 font-medium hidden sm:inline">Invite Code:</span>
                  <span className="text-xs font-mono font-bold text-indigo-400 tracking-wider">
                    {currentProject?.shareCode || 'WS-1001'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(true)}
                  className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold border border-zinc-700 transition-colors"
                >
                  <span>📄</span> Executive Report
                </button>

                {activeTab === 'tasks' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAiModalOpen(true)}
                      className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md shadow-purple-600/20 transition-all"
                    >
                      <span>✨</span> AI Breakdown
                    </button>
                    <button
                      type="button"
                      onClick={() => openTaskModal('todo')}
                      className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors shadow-md shadow-indigo-600/20"
                    >
                      <span>+</span> <span className="hidden sm:inline">Add Task</span><span className="sm:hidden">Task</span>
                    </button>
                  </div>
                )}
                {activeTab === 'submissions' && (
                  <button
                    type="button"
                    onClick={() => setIsSubmissionModalOpen(true)}
                    className="flex items-center gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors shadow-md shadow-emerald-600/20"
                  >
                    <span>+</span> <span className="hidden sm:inline">Submit Deliverable</span><span className="sm:hidden">Submit</span>
                  </button>
                )}
              </div>
            </header>

            <div className="p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
              {/* TAB 1: TASK BOARD */}
              {activeTab === 'tasks' && (
                <div className="space-y-6">
                  {/* Filters & CSV Export */}
                  <div className="p-4 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 flex flex-wrap gap-4 items-center justify-between">
                    <div className="flex-1 min-w-[200px]">
                      <input
                        type="text"
                        placeholder="🔍 Search tasks, tags, or assignees..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-zinc-800/80 border border-zinc-700/60 text-white text-xs placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <select
                        value={selectedAssigneeFilter}
                        onChange={(e) => setSelectedAssigneeFilter(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-xs text-zinc-300 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="all">All Assignees</option>
                        {availableMembers.map((assignee) => (
                          <option key={assignee} value={assignee}>{assignee}</option>
                        ))}
                      </select>

                      <select
                        value={selectedPriorityFilter}
                        onChange={(e) => setSelectedPriorityFilter(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-xs text-zinc-300 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="all">All Priorities</option>
                        <option value="high">🔴 High Priority</option>
                        <option value="medium">🟡 Medium Priority</option>
                        <option value="low">🔵 Low Priority</option>
                      </select>

                      <button
                        type="button"
                        onClick={exportTasksToCSV}
                        className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-indigo-300 border border-zinc-700 flex items-center gap-1.5"
                        title="Download CSV task dump"
                      >
                        <span>📥</span> <span className="hidden sm:inline">Export CSV</span>
                      </button>

                      {(searchQuery || selectedPriorityFilter !== 'all' || selectedAssigneeFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setSelectedPriorityFilter('all');
                            setSelectedAssigneeFilter('all');
                          }}
                          className="text-xs text-indigo-400 hover:text-indigo-300 px-2 py-1 underline font-medium"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Kanban Board */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* To Do */}
                    <div
                      onDragOver={onDragOver}
                      onDrop={(e) => onDrop(e, 'todo')}
                      className="p-4 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 min-h-[420px] md:min-h-[480px] flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-4 px-1">
                          <span className="font-semibold text-sm text-zinc-300">To Do</span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 font-mono">
                            {filteredTasks.filter((t) => t?.category === 'todo').length}
                          </span>
                        </div>

                        <div className="space-y-3">
                          {filteredTasks
                            .filter((t) => t?.category === 'todo')
                            .map((task) => (
                              <div
                                key={task.id}
                                draggable
                                onDragStart={(e) => onDragStart(e, task.id)}
                                onClick={() => setEditingTask(task)}
                                className="p-4 rounded-xl bg-[#13151f] border border-zinc-800 hover:border-indigo-500/50 cursor-grab active:cursor-grabbing transition-all group relative shadow-sm space-y-2.5"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
                                    {task.tag || 'General'}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded ${getPriorityStyle(task.priority)}`}>
                                      {task.priority || 'medium'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteTask(task.id);
                                      }}
                                      className="text-zinc-600 hover:text-red-400 text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </div>

                                <h4 className="text-sm font-medium text-zinc-100 leading-snug">{task.title || 'Untitled Task'}</h4>

                                <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between text-[10px] text-zinc-400">
                                  <span className="flex items-center gap-1.5 font-semibold text-indigo-300 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-500/30">
                                    👤 {task.assignee || 'Unassigned'}
                                  </span>
                                  {task.lastModifiedBy && (
                                    <span className="text-zinc-500 truncate max-w-[120px]">
                                      {task.lastModifiedBy}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openTaskModal('todo')}
                        className="w-full mt-4 py-2 rounded-xl border border-dashed border-zinc-700/80 hover:border-indigo-500 text-xs text-zinc-400 hover:text-indigo-300 transition-colors flex items-center justify-center gap-1.5"
                      >
                        <span>+</span> Add Task to To Do
                      </button>
                    </div>

                    {/* In Progress */}
                    <div
                      onDragOver={onDragOver}
                      onDrop={(e) => onDrop(e, 'in_progress')}
                      className="p-4 rounded-2xl bg-zinc-900/40 border border-indigo-500/20 min-h-[420px] md:min-h-[480px] flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-4 px-1">
                          <span className="font-semibold text-sm text-indigo-400">In Progress</span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-950/60 border border-indigo-500/30 text-indigo-300 font-mono">
                            {filteredTasks.filter((t) => t?.category === 'in_progress').length}
                          </span>
                        </div>

                        <div className="space-y-3">
                          {filteredTasks
                            .filter((t) => t?.category === 'in_progress')
                            .map((task) => (
                              <div
                                key={task.id}
                                draggable
                                onDragStart={(e) => onDragStart(e, task.id)}
                                onClick={() => setEditingTask(task)}
                                className="p-4 rounded-xl bg-[#13151f] border border-indigo-500/30 hover:border-indigo-400 cursor-grab active:cursor-grabbing transition-all group relative shadow-md shadow-indigo-950/20 space-y-2.5"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
                                    {task.tag || 'General'}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded ${getPriorityStyle(task.priority)}`}>
                                      {task.priority || 'medium'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteTask(task.id);
                                      }}
                                      className="text-zinc-600 hover:text-red-400 text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </div>

                                <h4 className="text-sm font-medium text-zinc-100 leading-snug">{task.title || 'Untitled Task'}</h4>

                                <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between text-[10px] text-zinc-400">
                                  <span className="flex items-center gap-1.5 font-semibold text-indigo-300 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-500/30">
                                    👤 {task.assignee || 'Unassigned'}
                                  </span>
                                  {task.lastModifiedBy && (
                                    <span className="text-zinc-500 truncate max-w-[120px]">
                                      {task.lastModifiedBy}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openTaskModal('in_progress')}
                        className="w-full mt-4 py-2 rounded-xl border border-dashed border-zinc-700/80 hover:border-indigo-500 text-xs text-zinc-400 hover:text-indigo-300 transition-colors flex items-center justify-center gap-1.5"
                      >
                        <span>+</span> Add Task to In Progress
                      </button>
                    </div>

                    {/* Completed */}
                    <div
                      onDragOver={onDragOver}
                      onDrop={(e) => onDrop(e, 'completed')}
                      className="p-4 rounded-2xl bg-zinc-900/40 border border-emerald-500/20 min-h-[420px] md:min-h-[480px] flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-4 px-1">
                          <span className="font-semibold text-sm text-emerald-400">Completed</span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 font-mono">
                            {filteredTasks.filter((t) => t?.category === 'completed').length}
                          </span>
                        </div>

                        <div className="space-y-3">
                          {filteredTasks
                            .filter((t) => t?.category === 'completed')
                            .map((task) => (
                              <div
                                key={task.id}
                                draggable
                                onDragStart={(e) => onDragStart(e, task.id)}
                                onClick={() => setEditingTask(task)}
                                className="p-4 rounded-xl bg-[#13151f] border border-emerald-500/30 hover:border-emerald-400 cursor-grab active:cursor-grabbing transition-all group relative space-y-2.5"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
                                    {task.tag || 'General'}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded ${getPriorityStyle(task.priority)}`}>
                                      {task.priority || 'medium'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteTask(task.id);
                                      }}
                                      className="text-zinc-600 hover:text-red-400 text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </div>

                                <h4 className="text-sm font-medium text-zinc-400 line-through leading-snug">
                                  {task.title || 'Untitled Task'}
                                </h4>

                                <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between text-[10px] text-zinc-400">
                                  <span className="flex items-center gap-1.5 font-semibold text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/30">
                                    ✓ {task.assignee || 'Unassigned'}
                                  </span>
                                  {task.lastModifiedBy && (
                                    <span className="text-emerald-400 truncate max-w-[120px]">
                                      {task.lastModifiedBy}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openTaskModal('completed')}
                        className="w-full mt-4 py-2 rounded-xl border border-dashed border-zinc-700/80 hover:border-emerald-500 text-xs text-zinc-400 hover:text-emerald-300 transition-colors flex items-center justify-center gap-1.5"
                      >
                        <span>+</span> Add Task to Completed
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: DELIVERABLES */}
              {activeTab === 'submissions' && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xl font-bold text-white">Deliverables & Code Submissions</h3>
                      <p className="text-xs text-zinc-400 mt-1">Submit links for mentor review. Mentors can approve, score, and leave feedback.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSubmissionModalOpen(true)}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow"
                    >
                      + Submit Deliverable
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {submissions.map((sub) => (
                      <div key={sub.id} className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="font-bold text-white text-base">{sub.title}</h4>
                          <div className="flex items-center gap-2">
                            {sub.grade && (
                              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                                Grade: {sub.grade}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                sub.status === 'Approved'
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                  : sub.status === 'Needs Revision'
                                  ? 'bg-red-500/10 text-red-400 border-red-500/30'
                                  : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30'
                              }`}
                            >
                              {sub.status}
                            </span>
                          </div>
                        </div>

                        <div className="text-xs font-mono bg-black/40 p-2.5 rounded-xl border border-zinc-800/80 break-all text-zinc-300">
                          {sub.repoUrl}
                        </div>

                        {sub.feedback && (
                          <div className="p-3 rounded-xl bg-zinc-800/40 border border-zinc-700/50 text-xs space-y-1">
                            <span className="text-indigo-400 font-semibold">Mentor Review Notes:</span>
                            <p className="text-zinc-200">{sub.feedback}</p>
                            {sub.reviewedBy && (
                              <p className="text-[10px] text-zinc-500 pt-1">Reviewed by: {sub.reviewedBy}</p>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between border-t border-zinc-800 pt-3 text-xs">
                          <span className="text-zinc-500">Submitted by: {sub.submittedBy}</span>
                          <a href={sub.repoUrl} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline font-medium">
                            View Repository →
                          </a>
                        </div>

                        {profile.role === 'professional' && (
                          <div className="pt-2 border-t border-zinc-800/80">
                            <button
                              type="button"
                              onClick={() => openReviewModal(sub)}
                              className="w-full py-2 bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
                            >
                              <span>✍️</span> Review, Grade & Leave Feedback
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 3: PROJECTS */}
              {activeTab === 'projects' && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xl font-bold text-white">Project Workspaces</h3>
                      <p className="text-xs text-zinc-400 mt-1">Manage team projects, invite codes, and permissions.</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {projects.map((proj) => (
                      <div
                        key={proj.id}
                        className={`p-5 rounded-2xl border transition-all space-y-3.5 ${
                          proj.id === currentProjectId ? 'bg-indigo-950/20 border-indigo-500/50' : 'bg-zinc-900/60 border-zinc-800'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <h4 className="font-bold text-white text-base">{proj.name}</h4>
                          {proj.id === currentProjectId ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-600 text-white">Active</span>
                          ) : (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">{proj.shareCode}</span>
                          )}
                        </div>

                        <p className="text-xs text-zinc-400">{proj.description}</p>

                        <div className="p-2.5 rounded-xl bg-black/40 border border-zinc-800/80 text-xs space-y-1">
                          <div className="flex justify-between text-zinc-400">
                            <span>Leader:</span>
                            <span className="text-zinc-200 font-medium">{proj.leaderEmail}</span>
                          </div>
                          <div className="flex justify-between text-zinc-400">
                            <span>Team Members:</span>
                            <span className="text-zinc-200 font-medium">{proj.members?.join(', ') || 'None'}</span>
                          </div>
                        </div>

                        <div className="pt-2 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentProjectId(proj.id);
                              setActiveTab('tasks');
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200"
                          >
                            Switch to Workspace →
                          </button>
                          <span className="text-[11px] text-zinc-500">Share Code: <strong className="text-indigo-400">{proj.shareCode}</strong></span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 4: CHAT & LIVE VIDEO/AUDIO HUDDLE */}
              {activeTab === 'network' && (
                <div className="space-y-6">
                  {/* Top Call Action Bar */}
                  <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-white text-sm">Team Standup & Video Huddle</h4>
                      <p className="text-xs text-zinc-400">Collaborate with live voice, webcam, and text chat.</p>
                    </div>

                    {!isInHuddle ? (
                      <button
                        type="button"
                        onClick={startHuddle}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/30"
                      >
                        <span>📹</span> Start Video/Audio Huddle
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={toggleMute}
                          className={`px-3 py-2 rounded-xl text-xs font-semibold border ${
                            isMuted ? 'bg-red-500/20 text-red-400 border-red-500/40' : 'bg-zinc-800 text-zinc-200 border-zinc-700'
                          }`}
                        >
                          {isMuted ? '🔇 Unmute' : '🎙️ Mute'}
                        </button>
                        <button
                          type="button"
                          onClick={toggleVideo}
                          className={`px-3 py-2 rounded-xl text-xs font-semibold border ${
                            isVideoOff ? 'bg-amber-500/20 text-amber-400 border-amber-500/40' : 'bg-zinc-800 text-zinc-200 border-zinc-700'
                          }`}
                        >
                          {isVideoOff ? '📷 Enable Camera' : '🚫 Stop Video'}
                        </button>
                        <button
                          type="button"
                          onClick={endHuddle}
                          className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-semibold"
                        >
                          Leave Call
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Video Grid when call is active */}
                  {isInHuddle && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="relative rounded-2xl bg-black border border-indigo-500/40 overflow-hidden h-60 flex items-center justify-center">
                        <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                        <span className="absolute bottom-3 left-3 bg-black/70 px-2.5 py-1 rounded-lg text-xs font-semibold text-white">
                          You ({profile.name})
                        </span>
                      </div>

                      <div className="rounded-2xl bg-zinc-900/40 border border-dashed border-zinc-700 h-60 flex flex-col items-center justify-center p-6 text-center space-y-2">
                        <span className="text-2xl">👥</span>
                        <p className="text-xs font-medium text-zinc-300">Teammates can join this huddle anytime</p>
                        <span className="text-[11px] font-mono text-zinc-500">Channel: {currentProject?.shareCode || 'WS-1001'}</span>
                      </div>
                    </div>
                  )}

                  {/* Persistent Chat */}
                  <div className="flex flex-col h-[480px] rounded-2xl bg-zinc-900/40 border border-zinc-800/80 p-5">
                    <div className="border-b border-zinc-800 pb-3 mb-3 flex items-center justify-between">
                      <h4 className="font-bold text-white text-sm">Real-Time Team Room</h4>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        ● Active
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-3 pr-2">
                      {chatMessages.map((m) => (
                        <div
                          key={m.id}
                          className={`flex flex-col group ${m.sender === profile.name ? 'items-end' : 'items-start'}`}
                        >
                          <div className="flex items-center gap-2 text-[10px] text-zinc-400 mb-0.5">
                            <span className="font-semibold text-zinc-300">{m.sender}</span>
                            <span className="capitalize text-indigo-400">({m.role})</span>
                            <span>• {m.time}</span>
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(m.id)}
                              className="text-zinc-600 hover:text-red-400 text-xs opacity-0 group-hover:opacity-100 transition-opacity ml-1"
                              title="Delete Message"
                            >
                              🗑
                            </button>
                          </div>
                          <div
                            className={`px-3 py-2 rounded-xl text-xs max-w-[80%] ${
                              m.sender === profile.name
                                ? 'bg-indigo-600 text-white rounded-tr-none'
                                : 'bg-zinc-800 text-zinc-200 rounded-tl-none border border-zinc-700'
                            }`}
                          >
                            {m.text}
                          </div>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleSendMessage} className="pt-3 border-t border-zinc-800 flex gap-2">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Type a team message..."
                        className="flex-1 px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition-colors"
                      >
                        Send
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {/* TAB 5: ANALYTICS & HEALTH */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Top Stats */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                    <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1">
                      <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Total Tasks</p>
                      <p className="text-3xl font-bold text-white">{totalTasks}</p>
                      <span className="text-[10px] text-zinc-400 font-mono">100% Volume</span>
                    </div>

                    <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1">
                      <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Completion Health</p>
                      <p className="text-3xl font-bold text-emerald-400">{completionPercentage}%</p>
                      <span className="text-[10px] text-emerald-500 font-mono">{completedTasks} of {totalTasks} finished</span>
                    </div>

                    <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1">
                      <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Milestones Submitted</p>
                      <p className="text-3xl font-bold text-indigo-400">{submissions.length}</p>
                      <span className="text-[10px] text-indigo-400 font-mono">
                        {submissions.filter((s) => s.status === 'Approved').length} Approved
                      </span>
                    </div>

                    <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1">
                      <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Your Position</p>
                      <p className="text-2xl font-bold text-purple-400 capitalize">{profile.position}</p>
                      <span className="text-[10px] text-zinc-400 font-mono">{profile.role}</span>
                    </div>
                  </div>

                  {/* Visual Progress Breakdown & Workload Distribution */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Project Health Progress */}
                    <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-5">
                      <h4 className="text-sm font-bold text-white flex items-center justify-between">
                        <span>Project Status Distribution</span>
                        <span className="text-xs font-mono text-indigo-400">{completionPercentage}% Completed</span>
                      </h4>

                      {/* Stacked Progress Bar */}
                      <div className="w-full h-4 bg-zinc-800 rounded-full overflow-hidden flex shadow-inner">
                        <div
                          style={{ width: `${totalTasks ? (completedTasks / totalTasks) * 100 : 0}%` }}
                          className="bg-emerald-500 transition-all duration-500"
                          title={`Completed: ${completedTasks}`}
                        />
                        <div
                          style={{ width: `${totalTasks ? (inProgressTasks / totalTasks) * 100 : 0}%` }}
                          className="bg-indigo-500 transition-all duration-500"
                          title={`In Progress: ${inProgressTasks}`}
                        />
                        <div
                          style={{ width: `${totalTasks ? (todoTasks / totalTasks) * 100 : 0}%` }}
                          className="bg-zinc-600 transition-all duration-500"
                          title={`To Do: ${todoTasks}`}
                        />
                      </div>

                      {/* Legend */}
                      <div className="grid grid-cols-3 gap-2 pt-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/20">
                          <span className="text-emerald-400 font-bold block">✓ Completed</span>
                          <span className="text-zinc-300 font-mono">{completedTasks} tasks</span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-indigo-950/30 border border-indigo-500/20">
                          <span className="text-indigo-400 font-bold block">⚡ In Progress</span>
                          <span className="text-zinc-300 font-mono">{inProgressTasks} tasks</span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-zinc-800/40 border border-zinc-700/30">
                          <span className="text-zinc-400 font-bold block">📋 To Do</span>
                          <span className="text-zinc-300 font-mono">{todoTasks} tasks</span>
                        </div>
                      </div>
                    </div>

                    {/* Member Workload Distribution */}
                    <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-4">
                      <h4 className="text-sm font-bold text-white">Team Member Workload Allocation</h4>

                      <div className="space-y-3 max-h-[180px] overflow-y-auto pr-1">
                        {assigneeBreakdown.map((member) => (
                          <div key={member.name} className="space-y-1.5">
                            <div className="flex justify-between text-xs">
                              <span className="font-semibold text-zinc-300">👤 {member.name}</span>
                              <span className="font-mono text-zinc-400">
                                {member.count} tasks ({member.percent}%)
                              </span>
                            </div>
                            <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                              <div
                                style={{ width: `${member.percent}%` }}
                                className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-500"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      {authStep > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 text-white shadow-2xl space-y-5">
            <div className="flex border-b border-zinc-800 pb-3">
              <button
                type="button"
                onClick={() => { setAuthMode('signin'); setAuthError(''); }}
                className={`flex-1 text-center py-1.5 text-xs font-semibold transition-all ${
                  authMode === 'signin' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-zinc-500'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('signup'); setAuthError(''); }}
                className={`flex-1 text-center py-1.5 text-xs font-semibold transition-all ${
                  authMode === 'signup' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-zinc-500'
                }`}
              >
                Sign Up (Leader / Member / Solo)
              </button>
            </div>

            {authError && (
              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
                {authError}
              </div>
            )}

            {authMode === 'signin' ? (
              <form onSubmit={handleSignInSubmit} className="space-y-4">
                <div>
                  <h3 className="text-lg font-bold text-white">Welcome Back</h3>
                  <p className="text-xs text-zinc-400 mt-1">Sign in with your email and password.</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    placeholder="name@colab.com"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    placeholder="••••••••"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm rounded-xl transition-colors"
                >
                  Enter Workspace
                </button>
              </form>
            ) : (
              <form onSubmit={handleSignUpSubmit} className="space-y-3.5 max-h-[65vh] overflow-y-auto pr-1">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Your Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Charan"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    placeholder="name@gmail.com"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    placeholder="Create password"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">Role</label>
                    <select
                      value={selectedRole}
                      onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                    >
                      <option value="student">🎓 Student</option>
                      <option value="professional">💼 Professional (Mentor)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">Work Mode</label>
                    <select
                      value={selectedMode}
                      onChange={(e) => setSelectedMode(e.target.value as WorkMode)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                    >
                      <option value="single">Single / Solo</option>
                      <option value="group">Group / Team</option>
                    </select>
                  </div>
                </div>

                {selectedMode === 'group' && (
                  <div className="p-3 rounded-xl bg-zinc-800/50 border border-zinc-700/60 space-y-3">
                    <label className="block text-xs font-semibold text-indigo-300">Group Position</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedGroupPosition('leader')}
                        className={`py-2 rounded-lg text-xs font-medium transition-all ${
                          selectedGroupPosition === 'leader' ? 'bg-indigo-600 text-white font-semibold' : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        👑 Group Leader (Create)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedGroupPosition('member')}
                        className={`py-2 rounded-lg text-xs font-medium transition-all ${
                          selectedGroupPosition === 'member' ? 'bg-indigo-600 text-white font-semibold' : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        🤝 Team Member (Join)
                      </button>
                    </div>

                    {selectedGroupPosition === 'leader' ? (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-zinc-400 mb-1">Project Title</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g., Verilog RISC-V Architecture"
                            value={initialProjectTitle}
                            onChange={(e) => setInitialProjectTitle(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-400 mb-1">
                            Team Member Names (comma separated)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g., Alex, Kiran, Priya"
                            value={teamMembersInput}
                            onChange={(e) => setTeamMembersInput(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="block text-xs font-medium text-zinc-400 mb-1">Enter Leader's Share Code</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g., WS-1001"
                          value={joinCodeInput}
                          onChange={(e) => setJoinCodeInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs font-mono uppercase focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 mt-2 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs rounded-xl transition-colors"
                >
                  {selectedMode === 'group' && selectedGroupPosition === 'member' ? 'Join Team Workspace' : 'Create & Launch Workspace'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal: Create Task */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 text-white shadow-2xl space-y-4">
            <h3 className="text-lg font-bold">Add Task</h3>
            <form onSubmit={handleCreateTask} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Task Title / Description</label>
                <input
                  type="text"
                  required
                  placeholder="Describe task..."
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Specification Tag</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Verilog, Next.js"
                    value={newTaskTag}
                    onChange={(e) => setNewTaskTag(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Assignee</label>
                  <select
                    value={newTaskAssignee}
                    onChange={(e) => setNewTaskAssignee(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  >
                    {availableMembers.map((member) => (
                      <option key={member} value={member}>👤 {member}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Priority Level</label>
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                >
                  <option value="high">🔴 High Priority</option>
                  <option value="medium">🟡 Medium Priority</option>
                  <option value="low">🔵 Low Priority</option>
                </select>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="flex-1 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                >
                  Save Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: AI Milestone Breakdown */}
      {isAiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-purple-500/40 p-6 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2 text-white">
                <span className="text-purple-400">✨</span> AI Task Decomposition
              </h3>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-500/30">
                Smart Engine
              </span>
            </div>

            <p className="text-xs text-zinc-400">
              Enter a high-level project goal or milestone. The assistant will break it down into modular technical tasks with tags and priority rankings.
            </p>

            <form onSubmit={handleGenerateAiTasks} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">Milestone Objective</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Design 32-bit ALU with carry-lookahead adder"
                  value={aiGoalInput}
                  onChange={(e) => setAiGoalInput(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAiModalOpen(false)}
                  className="flex-1 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isGeneratingAi}
                  className="flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium transition-colors flex items-center justify-center gap-2 shadow"
                >
                  {isGeneratingAi ? 'Decomposing...' : '✨ Generate Subtasks'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Task */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 text-white shadow-2xl space-y-4">
            <h3 className="text-lg font-bold">Edit Task Details</h3>
            <form onSubmit={handleSaveEditedTask} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Task Title</label>
                <input
                  type="text"
                  required
                  value={editingTask.title || ''}
                  onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Specification Tag</label>
                  <input
                    type="text"
                    required
                    value={editingTask.tag || ''}
                    onChange={(e) => setEditingTask({ ...editingTask, tag: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Assignee</label>
                  <select
                    value={editingTask.assignee || availableMembers[0] || 'Unassigned'}
                    onChange={(e) => setEditingTask({ ...editingTask, assignee: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  >
                    {availableMembers.map((member) => (
                      <option key={member} value={member}>👤 {member}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Priority</label>
                <select
                  value={editingTask.priority || 'medium'}
                  onChange={(e) => setEditingTask({ ...editingTask, priority: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                >
                  <option value="high">🔴 High Priority</option>
                  <option value="medium">🟡 Medium Priority</option>
                  <option value="low">🔵 Low Priority</option>
                </select>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="flex-1 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                >
                  Update Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Deliverable Submission */}
      {isSubmissionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 text-white shadow-2xl space-y-4">
            <h3 className="text-lg font-bold">Submit Deliverable</h3>
            <form onSubmit={handleCreateSubmission} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Deliverable Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Phase 1 Implementation"
                  value={submissionTitle}
                  onChange={(e) => setSubmissionTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">GitHub / Live URL</label>
                <input
                  type="url"
                  required
                  placeholder="https://github.com/your-team/repo"
                  value={submissionRepoUrl}
                  onChange={(e) => setSubmissionRepoUrl(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSubmissionModalOpen(false)}
                  className="flex-1 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                >
                  Submit for Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Mentor Review & Grade */}
      {reviewingSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Review & Grade Deliverable</h3>
              <span className="text-xs text-indigo-400 font-mono font-semibold">Professional Role</span>
            </div>

            <form onSubmit={handleSaveMentorReview} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Deliverable Title</label>
                <p className="text-sm font-semibold text-zinc-200">{reviewingSubmission.title}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Review Status</label>
                  <select
                    value={mentorStatusInput}
                    onChange={(e) => setMentorStatusInput(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  >
                    <option value="Approved">🟢 Approved</option>
                    <option value="Needs Revision">🔴 Needs Revision</option>
                    <option value="Under Review">🟡 Under Review</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Milestone Grade</label>
                  <input
                    type="text"
                    placeholder="e.g. A+, 95/100, Passed"
                    value={mentorGradeInput}
                    onChange={(e) => setMentorGradeInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Detailed Feedback & Suggestions</label>
                <textarea
                  rows={3}
                  placeholder="Explain suggestions, requirements, or praises..."
                  value={mentorFeedbackInput}
                  onChange={(e) => setMentorFeedbackInput(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewingSubmission(null)}
                  className="flex-1 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                >
                  Submit Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Executive Project Report */}
      {isReportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-zinc-900 border border-zinc-800 p-8 text-white shadow-2xl max-h-[90vh] overflow-y-auto space-y-6">
            <div className="flex items-start justify-between border-b border-zinc-800 pb-4">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-widest text-indigo-400">Executive Workspace Report</span>
                <h2 className="text-2xl font-bold text-white mt-1">{currentProject?.name || 'Project Workspace'}</h2>
                <p className="text-xs text-zinc-400 mt-0.5">{currentProject?.description || 'Team engineering schedule and milestones'}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow"
                >
                  🖨️ Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(false)}
                  className="text-zinc-500 hover:text-white px-2 py-1 text-sm font-bold"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs bg-black/40 p-4 rounded-xl border border-zinc-800">
              <div>
                <span className="text-zinc-500 font-semibold block">Leader:</span>
                <span className="text-zinc-200">{currentProject?.leaderEmail || 'Leader'}</span>
              </div>
              <div>
                <span className="text-zinc-500 font-semibold block">Share Code:</span>
                <span className="font-mono text-indigo-400 font-bold">{currentProject?.shareCode || 'WS-1001'}</span>
              </div>
              <div>
                <span className="text-zinc-500 font-semibold block">Active Roster:</span>
                <span className="text-zinc-200">{currentProject?.members?.join(', ') || 'Solo'}</span>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-bold text-zinc-200">Tasks Breakdown ({tasks.length})</h4>
              <div className="border border-zinc-800 rounded-xl overflow-hidden text-xs overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-zinc-800/60 text-zinc-400 border-b border-zinc-800">
                    <tr>
                      <th className="p-2.5">Task Description</th>
                      <th className="p-2.5">Tag</th>
                      <th className="p-2.5">Priority</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">Assignee</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                    {tasks.map((t) => (
                      <tr key={t?.id || Math.random()} className="hover:bg-zinc-800/20">
                        <td className="p-2.5 font-medium text-white">{t?.title || 'Untitled Task'}</td>
                        <td className="p-2.5 font-mono text-[11px]">{t?.tag || 'General'}</td>
                        <td className="p-2.5 uppercase text-[10px] font-bold">{t?.priority || 'medium'}</td>
                        <td className="p-2.5 capitalize">{t?.category ? t.category.replace('_', ' ') : 'todo'}</td>
                        <td className="p-2.5 text-indigo-300 font-medium">{t?.assignee || 'Unassigned'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-bold text-zinc-200">Deliverables & Review Audit</h4>
              <div className="space-y-2">
                {submissions.map((s) => (
                  <div key={s?.id || Math.random()} className="p-3.5 rounded-xl bg-zinc-800/40 border border-zinc-800 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-white">{s?.title || 'Untitled Deliverable'}</span>
                      <span className="font-mono text-emerald-400 font-bold">Grade: {s?.grade || 'Pending'}</span>
                    </div>
                    <p className="text-zinc-400 font-mono text-[11px] break-all">{s?.repoUrl || ''}</p>
                    <p className="text-zinc-300 pt-1">
                      <strong>Mentor Notes:</strong> {s?.feedback || 'Under active evaluation.'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}