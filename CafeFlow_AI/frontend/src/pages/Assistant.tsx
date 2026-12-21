import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {ArrowRight, Sparkles} from 'lucide-react';
import {api} from '../api';
import {Btn, PageTitle, Status, cls} from '../ui';

type Message = {role: 'user' | 'assistant'; content: string};
const SUGGESTIONS = ['Tình hình hôm nay?', 'Cần nhập hàng gì?', 'Dự báo doanh thu ngày mai?', 'Giờ cao điểm?', 'So sánh tuần này?', 'Món bán chậm?', 'Bill giảm giá hôm nay?', 'Chi tiêu hôm nay?'];

export default function Assistant() {
  const [messages, setMessages] = useState<Message[]>([{role: 'assistant', content: 'Xin chào! Bạn có thể hỏi về doanh thu, tồn kho, giá món hoặc lãi gộp hôm nay.'}]);
  const [text, setText] = useState('');
  const reply = (content: string) => setMessages(m => [...m, {role: 'assistant', content}]);
  const send = useMutation({
    mutationFn: (message: string) => api<{reply: string}>('assistant', {message}),
    onSuccess: r => reply(r.reply),
    onError: e => reply(`Không thể truy vấn: ${e.message}`),
  });

  const ask = (question: string) => {
    if (!question.trim() || send.isPending) return;
    setText('');
    setMessages(m => [...m, {role: 'user', content: question}]);
    send.mutate(question);
  };

  return <>
    <PageTitle label="CAFEFLOW INTELLIGENCE" title={<>Hỏi điều gì, <em>biết ngay.</em></>} desc="Trợ lý đọc dữ liệu vận hành của quán — chế độ demo miễn phí."/>
    <div className="chat-frame">
      <div className="chat-top">
        <div className="chat-bot-icon"><Sparkles size={20}/></div>
        <div><strong>Trợ lý CafeFlow AI</strong><small>Demo nội bộ · Chỉ đọc dữ liệu</small></div>
        <Status kind="ok">Sẵn sàng</Status>
      </div>
      <div className="chat-messages">
        {messages.map((m, i) => <div key={i} className={cls('chat-bubble', m.role === 'user' ? 'chat-user' : 'chat-ai')}>{m.content}</div>)}
        {send.isPending && <div className="chat-bubble chat-ai"><span className="typing"><i/><i/><i/></span></div>}
      </div>
      <div className="chat-suggestions">{SUGGESTIONS.map(s => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>
      <form className="chat-input" onSubmit={e => { e.preventDefault(); ask(text); }}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Nhập câu hỏi về quán cà phê..."/>
        <Btn type="submit" disabled={!text.trim() || send.isPending}><ArrowRight size={19}/></Btn>
      </form>
    </div>
  </>;
}
