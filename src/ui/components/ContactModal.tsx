import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Send } from 'lucide-react';
import { getBot } from '../../bots/botGen';
import { sendMessage } from '../../sim/actions';
import { toast } from '../../store/game';
import { Modal } from './ui';
import { BotAvatar } from './Avatar';

const TOPICS: [string, string][] = [
  ['Condition', 'Hi! Can you tell me more about the condition? Any scratches or flaws not shown?'],
  ['What’s included', 'Hi, what exactly is included? Original box, cables, accessories?'],
  ['Authenticity', 'Is this 100% authentic? Do you have proof of purchase?'],
  ['More photos', 'Could you send a few more photos, especially close-ups?'],
  ['Shipping', 'How fast can you ship, and how will it be packed?'],
  ['Does it work', 'Has it been tested? Does everything work properly?'],
  ['Best price', 'Would you take a little less for this?'],
];

export function ContactModal({ botId, listingId, open, onClose, subject }: { botId: string; listingId?: string; open: boolean; onClose: () => void; subject?: string }) {
  const bot = getBot(botId);
  const [text, setText] = useState('');
  const nav = useNavigate();
  const send = () => {
    if (!text.trim()) return;
    const tid = sendMessage(botId, text, listingId, { subject });
    toast('Message sent', `${bot?.handle} usually replies within ${bot ? Math.max(1, Math.round(bot.replyMins * 0.35)) : 1} min.`, 'success', `/my/messages/${tid}`);
    setText('');
    onClose();
    nav(`/my/messages/${tid}`);
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Contact seller"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={send} disabled={!text.trim()}>
            <Send size={15} /> Send message
          </button>
        </>
      }
    >
      <div className="mb-4 flex items-center gap-3">
        <BotAvatar bot={bot} size={40} />
        <div>
          <div className="font-semibold">{bot?.handle}</div>
          <div className="text-xs text-fg-3">Keep all communication on BotBay. Never pay off-site.</div>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {TOPICS.map(([l, t]) => (
          <button key={l} className="chip" onClick={() => setText(t)}>
            {l}
          </button>
        ))}
      </div>
      <label className="label" htmlFor="contact-msg">
        Your message
      </label>
      <textarea id="contact-msg" data-autofocus className="input min-h-28" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your question…" />
    </Modal>
  );
}
