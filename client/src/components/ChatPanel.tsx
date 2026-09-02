'use client';

import { useState, useEffect } from 'react';
import { io, Socket } from 'socket.io-client';

interface Message {
  sender: string;
  role: string;
  text: string;
  time: string;
}

let socket: Socket;

export default function ChatPanel({ userEmail, userRole }: { userEmail: string; userRole: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputMsg, setInputMsg] = useState('');

  useEffect(() => {
    const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5001';
    socket = io(BACKEND_URL, {
      transports: ['websocket', 'polling'],
    });

    socket.on('chat_message', (data: Message) => {
      setMessages((prev) => [...prev, data]);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMsg.trim()) return;

    const payload: Message = {
      sender: userEmail.split('@')[0],
      role: userRole,
      text: inputMsg.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    socket.emit('send_message', payload);
    setMessages((prev) => [...prev, payload]);
    setInputMsg('');
  };

  return (
    <div className="flex flex-col h-[520px] rounded-2xl bg-zinc-900/50 border border-zinc-800/80 p-4">
      <div className="border-b border-zinc-800 pb-3 mb-3">
        <h3 className="font-bold text-white text-base">Colab Live Hub</h3>
        <p className="text-xs text-zinc-400">Real-time room for students & mentors</p>
      </div>

      {/* Message List */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-2">
        {messages.length === 0 ? (
          <p className="text-xs text-zinc-500 text-center py-10">No messages yet. Start the conversation!</p>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.sender === userEmail.split('@')[0] ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 mb-0.5">
                <span className="font-semibold text-zinc-300">{m.sender}</span>
                <span className="capitalize text-indigo-400">({m.role})</span>
                <span>• {m.time}</span>
              </div>
              <div
                className={`px-3 py-2 rounded-xl text-xs max-w-[80%] ${
                  m.sender === userEmail.split('@')[0]
                    ? 'bg-indigo-600 text-white rounded-tr-none'
                    : 'bg-zinc-800 text-zinc-200 rounded-tl-none border border-zinc-700'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Message Input */}
      <form onSubmit={handleSendMessage} className="pt-3 border-t border-zinc-800 flex gap-2">
        <input
          type="text"
          value={inputMsg}
          onChange={(e) => setInputMsg(e.target.value)}
          placeholder="Type a message to the workspace..."
          className="flex-1 px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs focus:outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition-colors"
        >
          Send
        </button>
      </form>
    </div>
  );
}