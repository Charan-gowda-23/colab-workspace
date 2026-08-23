import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { PrismaClient, Priority, SubStatus } from '@prisma/client';
const app = express();
const server = http.createServer(app);
const prisma = new PrismaClient();
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
}));
app.use(express.json());
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
});
io.on('connection', (socket) => {
    // Live Chat Sync
    socket.on('send_message', async (data) => {
        try {
            await prisma.chatMessage.create({
                data: {
                    sender: data.sender,
                    role: data.role,
                    text: data.text,
                    time: data.time,
                },
            });
        }
        catch { }
        socket.broadcast.emit('chat_message', data);
    });
    socket.on('delete_message', async (messageId) => {
        try {
            await prisma.chatMessage.delete({ where: { id: messageId } });
        }
        catch { }
        socket.broadcast.emit('chat_message_deleted', messageId);
    });
    // Task Kanban Sync
    socket.on('task_created', (task) => {
        socket.broadcast.emit('task_created_sync', task);
    });
    socket.on('task_moved', (data) => {
        socket.broadcast.emit('task_moved_sync', data);
    });
    socket.on('task_deleted', (taskId) => {
        socket.broadcast.emit('task_deleted_sync', taskId);
    });
    // Deliverables & Mentor Review Sync
    socket.on('submission_created', (sub) => {
        socket.broadcast.emit('submission_created_sync', sub);
    });
    socket.on('submission_reviewed', (sub) => {
        socket.broadcast.emit('submission_reviewed_sync', sub);
    });
    // WebRTC Huddle Room Signaling
    socket.on('join_huddle', ({ room, userName }) => {
        socket.join(room);
        socket.to(room).emit('user_joined_huddle', { socketId: socket.id, userName });
    });
    socket.on('leave_huddle', ({ room }) => {
        socket.leave(room);
        socket.to(room).emit('user_left_huddle', { socketId: socket.id });
    });
    socket.on('huddle_signal', ({ targetSocketId, signalData, callerName }) => {
        io.to(targetSocketId).emit('huddle_signal_received', {
            senderSocketId: socket.id,
            signalData,
            callerName,
        });
    });
});
// Health check
app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
});
// AI Milestone Decomposition Endpoint
app.post('/api/ai/breakdown', (req, res) => {
    const { goal } = req.body;
    if (!goal) {
        return res.status(400).json({ error: 'Goal or milestone description required' });
    }
    const generatedSubtasks = [
        {
            title: `Define specifications and block architecture for ${goal}`,
            tag: 'Architecture',
            priority: 'HIGH',
            category: 'todo',
        },
        {
            title: `Implement core module logic and interfaces for ${goal}`,
            tag: 'Development',
            priority: 'HIGH',
            category: 'todo',
        },
        {
            title: `Write comprehensive verification testbenches for ${goal}`,
            tag: 'Testing',
            priority: 'MEDIUM',
            category: 'todo',
        },
        {
            title: `Prepare technical documentation & review submission for ${goal}`,
            tag: 'Documentation',
            priority: 'LOW',
            category: 'todo',
        },
    ];
    res.json({ tasks: generatedSubtasks });
});
// Projects API
app.get('/api/projects', async (_req, res) => {
    try {
        const projects = await prisma.project.findMany({
            orderBy: { createdAt: 'desc' },
        });
        res.json(projects);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/projects', async (req, res) => {
    const { name, description, shareCode, leaderEmail, leaderName, members } = req.body;
    try {
        const project = await prisma.project.create({
            data: {
                name,
                description: description || '',
                shareCode: shareCode.toUpperCase(),
                leaderEmail: leaderEmail || 'leader@colab.com',
                members: [leaderName || 'Leader', ...(members || [])],
            },
        });
        io.emit('projects_updated', await prisma.project.findMany());
        res.status(201).json(project);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/projects/join', async (req, res) => {
    const { shareCode, memberName } = req.body;
    try {
        const project = await prisma.project.findUnique({
            where: { shareCode: shareCode.trim().toUpperCase() },
        });
        if (!project) {
            return res.status(404).json({ error: `No workspace found with code "${shareCode.toUpperCase()}".` });
        }
        if (!project.members.includes(memberName)) {
            const updatedMembers = [...project.members, memberName];
            const updated = await prisma.project.update({
                where: { id: project.id },
                data: { members: updatedMembers },
            });
            io.emit('projects_updated', await prisma.project.findMany());
            return res.json({ success: true, project: updated });
        }
        res.json({ success: true, project });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// Tasks API
app.get('/api/tasks', async (_req, res) => {
    try {
        const tasks = await prisma.task.findMany({ orderBy: { createdAt: 'desc' } });
        res.json(tasks);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/tasks', async (req, res) => {
    const { title, tag, priority, category, assignee, lastModifiedBy, projectId } = req.body;
    try {
        let targetProjectId = projectId;
        if (!targetProjectId) {
            const firstProj = await prisma.project.findFirst();
            targetProjectId = firstProj ? firstProj.id : '';
        }
        let parsedPriority = Priority.MEDIUM;
        if (priority && Priority[priority.toUpperCase()]) {
            parsedPriority = Priority[priority.toUpperCase()];
        }
        const task = await prisma.task.create({
            data: {
                title,
                tag: tag || 'General',
                priority: parsedPriority,
                category: category || 'todo',
                assignee: assignee || null,
                lastModifiedBy: lastModifiedBy || null,
                projectId: targetProjectId,
            },
        });
        res.status(201).json(task);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.patch('/api/tasks/:id/move', async (req, res) => {
    const { id } = req.params;
    const { category, modifiedBy } = req.body;
    try {
        const updated = await prisma.task.update({
            where: { id },
            data: { category, lastModifiedBy: modifiedBy },
        });
        res.json(updated);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.delete('/api/tasks/:id', async (req, res) => {
    const { id } = req.params;
    try {
        await prisma.task.delete({ where: { id } });
        res.json({ success: true });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// Submissions API
app.get('/api/submissions', async (_req, res) => {
    try {
        const submissions = await prisma.submission.findMany({ orderBy: { createdAt: 'desc' } });
        res.json(submissions);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/submissions', async (req, res) => {
    const { title, repoUrl, submittedBy, projectId } = req.body;
    try {
        let targetProjectId = projectId;
        if (!targetProjectId) {
            const firstProj = await prisma.project.findFirst();
            targetProjectId = firstProj ? firstProj.id : '';
        }
        const sub = await prisma.submission.create({
            data: {
                title,
                repoUrl,
                submittedBy,
                projectId: targetProjectId,
            },
        });
        res.status(201).json(sub);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.patch('/api/submissions/:id/review', async (req, res) => {
    const { id } = req.params;
    const { status, feedback, grade, reviewedBy } = req.body;
    try {
        let parsedStatus = SubStatus.UNDER_REVIEW;
        if (status === 'Approved')
            parsedStatus = SubStatus.APPROVED;
        if (status === 'Needs Revision')
            parsedStatus = SubStatus.NEEDS_REVISION;
        const updated = await prisma.submission.update({
            where: { id },
            data: {
                status: parsedStatus,
                feedback,
                grade,
                reviewedBy,
            },
        });
        res.json(updated);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// Chat Messages API
app.get('/api/messages', async (_req, res) => {
    try {
        const messages = await prisma.chatMessage.findMany({
            take: 50,
            orderBy: { createdAt: 'asc' },
        });
        res.json(messages);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
const PORT = 5001;
server.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
});
