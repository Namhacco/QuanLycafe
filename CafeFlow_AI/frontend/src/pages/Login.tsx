import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {ArrowRight} from 'lucide-react';
import {api, type Session} from '../api';
import {Btn, ErrorNote} from '../ui';

export default function Login({onSuccess}: {onSuccess: (s: Session) => void}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const login = useMutation({mutationFn: () => api<Session>('login', {username, password}), onSuccess});

  return (
    <div className="login-shell">
      <div className="login-art">
        <div className="login-bean-scene" aria-hidden="true"><span className="bean bean-a"/><span className="bean bean-b"/><span className="bean bean-c"/><span className="bean bean-d"/></div>
        <div className="login-glow"/>
        <div className="login-art-content">
          <div className="brand brand-light"><img className="brand-logo" src={`${import.meta.env.BASE_URL}logo.png`} alt=""/> CafeFlow <em>AI</em></div>
          <div className="login-big">Every cup,<br/><i>a better flow.</i></div>
          <p>Quản lý bán hàng, nguyên liệu và hiệu suất quán cà phê — trên web và điện thoại.</p>
          <div className="login-chip">✦ SMARTER COFFEE · SMOOTHER OPERATIONS</div>
        </div>
      </div>
      <div className="login-form-area">
        <div className="login-form">
          <span className="eyebrow">CHÀO MỪNG TRỞ LẠI</span>
          <h1>Đăng nhập vào <em>CafeFlow.</em></h1>
          <p className="muted">Dùng tài khoản quản trị viên đã cấp. Nhân viên chỉ thấy chức năng của mình.</p>
          <form className="stack gap-lg" onSubmit={e => { e.preventDefault(); login.mutate(); }}>
            <label className="form-field"><span>Tên đăng nhập</span>
              <input autoFocus autoComplete="username" required value={username} onChange={e => setUsername(e.target.value)}/></label>
            <label className="form-field"><span>Mật khẩu</span>
              <input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)}/></label>
            {login.error && <ErrorNote message={login.error.message}/>}
            <Btn type="submit" full disabled={login.isPending}>{login.isPending ? 'Đang đăng nhập...' : 'Đăng nhập'} <ArrowRight size={17}/></Btn>
          </form>
        </div>
      </div>
    </div>
  );
}
