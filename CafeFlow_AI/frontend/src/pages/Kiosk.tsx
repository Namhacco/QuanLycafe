import {useEffect, useRef, useState} from 'react';
import jsQR from 'jsqr';
import {Camera, CheckCircle2, ScanFace, UserPlus, XCircle} from 'lucide-react';
import {api, isLead, money, ROLE_LABEL, type User} from '../api';
import {useApp} from '../App';
import {Btn, Empty, Group, PageTitle, Panel, Row, Segmented, Status, useData, useToast} from '../ui';

/**
 * Check-in kiosk, opened on the store's tablet / counter PC by a leader or the owner.
 * 1. The staff shows the QR from "Chấm công" on their own phone (it changes every minute).
 * 2. The camera reads the QR, then checks the face against the one the owner registered.
 * Camera access needs https or localhost.
 */
type FaceApi = typeof import('@vladmandic/face-api');
let faceApi: Promise<FaceApi> | null = null;
const loadFaceApi = () => faceApi ??= import('@vladmandic/face-api').then(async f => {
  const url = `${import.meta.env.BASE_URL}models`;
  await Promise.all([f.nets.tinyFaceDetector.loadFromUri(url), f.nets.faceLandmark68Net.loadFromUri(url), f.nets.faceRecognitionNet.loadFromUri(url)]);
  return f;
});

/** Camera + helpers to read a frame, a QR code and a face descriptor. */
function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let stream: MediaStream | undefined;
    navigator.mediaDevices?.getUserMedia({video: {facingMode: 'user', width: 640, height: 480}})
      .then(s => { stream = s; if (video.current) { video.current.srcObject = s; void video.current.play(); } })
      .catch(() => setError('Không mở được camera. Cho phép camera và mở trang bằng https hoặc localhost.'));
    return () => stream?.getTracks().forEach(t => t.stop());
  }, []);

  const frame = (width = 640) => {
    const v = video.current!; const c = document.createElement('canvas');
    c.width = width; c.height = Math.round(width * v.videoHeight / v.videoWidth);
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    return c;
  };
  const ready = () => !!video.current && video.current.readyState >= 2;
  const readQr = () => {
    if (!ready()) return '';
    const c = frame(480); const img = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    return jsQR(img.data, img.width, img.height)?.data || '';
  };
  const readFace = async () => {
    if (!ready()) return null;
    const f = await loadFaceApi();
    const r = await f.detectSingleFace(video.current!, new f.TinyFaceDetectorOptions({inputSize: 320, scoreThreshold: 0.5})).withFaceLandmarks().withFaceDescriptor();
    return r ? Array.from(r.descriptor) : null;
  };
  const photo = () => frame(320).toDataURL('image/jpeg', 0.7);
  return {video, error, readQr, readFace, photo};
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export default function Kiosk() {
  const {user} = useApp();
  const [mode, setMode] = useState<'punch' | 'enroll'>('punch');
  return <>
    <PageTitle label="ATTENDANCE KIOSK" title={<>Kiosk <em>chấm công.</em></>}
      desc="Đặt máy này ở quầy. Nhân viên đưa mã QR trên điện thoại của mình vào camera, sau đó nhìn thẳng để xác nhận khuôn mặt."
      action={isLead(user.role) && <Segmented value={mode} onChange={setMode} options={[['punch', 'Chấm công'], ['enroll', 'Đăng ký khuôn mặt']]}/>}/>
    {mode === 'punch' ? <Punch/> : <Enroll/>}
  </>;
}

type Result = {ok: boolean; title: string; text: string};

function Punch() {
  const cam = useCamera();
  const [status, setStatus] = useState('Đang tải mô hình nhận diện…');
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      await loadFaceApi().catch(() => setStatus('Không tải được mô hình nhận diện khuôn mặt.'));
      while (alive) {
        setStatus('Đưa mã QR chấm công trên điện thoại vào camera');
        const qr = cam.readQr();
        if (!qr) { await sleep(300); continue; }
        setStatus('Đã đọc mã QR. Nhìn thẳng vào camera…');
        let face: number[] | null = null;
        for (let i = 0; i < 12 && !face && alive; i++) { face = await cam.readFace(); if (!face) await sleep(250); }
        try {
          if (!face) throw new Error('Không thấy khuôn mặt. Đứng gần hơn và nhìn thẳng vào camera.');
          const r = await api<{action: 'in' | 'out'; name: string; time: string; late_minutes: number; late_penalty: number}>('kiosk_punch', {qr, descriptor: face, photo: cam.photo()});
          const late = r.late_minutes > 0 ? ` · trễ ${r.late_minutes} phút${r.late_penalty > 0 ? `, trừ ${money(r.late_penalty)}` : ''}` : '';
          setResult({ok: !late, title: r.name, text: `${r.action === 'in' ? 'Vào ca' : 'Kết thúc ca'} lúc ${r.time}${late}`});
        } catch (e) {
          setResult({ok: false, title: 'Không chấm công được', text: (e as Error).message});
        }
        await sleep(3500);
        if (alive) setResult(null);
      }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Panel title="Camera" right={<Status kind={cam.error ? 'bad' : 'ok'}>{cam.error ? 'Lỗi camera' : 'Đang hoạt động'}</Status>}>
      <div className="kiosk-stage">
        <video ref={cam.video} muted playsInline/>
        <div className="kiosk-frame"/>
        {result && <div className={`kiosk-result ${result.ok ? 'ok' : 'bad'}`}>
          {result.ok ? <CheckCircle2 size={54}/> : <XCircle size={54}/>}<h2>{result.title}</h2><p>{result.text}</p>
        </div>}
      </div>
      <p className="kiosk-status"><ScanFace size={18}/> {cam.error || status}</p>
    </Panel>
  );
}

/** Owner: register each employee's face (3 shots averaged). */
function Enroll() {
  const cam = useCamera();
  const toast = useToast();
  const team = useData<{items: User[]}>('team');
  const [busy, setBusy] = useState(0);

  const enroll = async (u: User) => {
    setBusy(u.id);
    try {
      const shots: number[][] = [];
      for (let i = 0; i < 20 && shots.length < 3; i++) { const f = await cam.readFace(); if (f) shots.push(f); await sleep(300); }
      if (shots.length < 3) throw new Error('Không thấy rõ khuôn mặt. Nhìn thẳng vào camera, đủ ánh sáng.');
      const descriptor = shots[0].map((_, k) => shots.reduce((s, x) => s + x[k], 0) / shots.length);
      await api('face_enroll', {user_id: u.id, descriptor, photo: cam.photo()});
      toast(`Đã đăng ký khuôn mặt cho ${u.full_name}`);
      void team.refetch();
    } catch (e) {
      toast((e as Error).message, true);
    } finally { setBusy(0); }
  };

  return (
    <div className="two-cols">
      <Panel title="Camera">
        <div className="kiosk-stage"><video ref={cam.video} muted playsInline/><div className="kiosk-frame"/></div>
        <p className="kiosk-status"><Camera size={18}/> {cam.error || 'Nhân viên nhìn thẳng vào camera rồi bấm “Đăng ký” cạnh tên họ.'}</p>
      </Panel>
      <Panel title="Nhân viên">
        {team.data?.items.length ? <Group>{team.data.items.filter(u => Number(u.is_active)).map(u =>
          <Row key={u.id} title={u.full_name} sub={`${ROLE_LABEL[u.role]} · ${Number(u.has_face) ? 'đã có khuôn mặt' : 'chưa đăng ký'}`}
            right={<Btn variant={Number(u.has_face) ? 'outline' : 'primary'} disabled={!!busy || !!cam.error} onClick={() => enroll(u)}>
              <UserPlus size={15}/> {busy === u.id ? 'Đang chụp…' : Number(u.has_face) ? 'Đăng ký lại' : 'Đăng ký'}</Btn>}/>)}
        </Group> : <Empty text="Chưa có nhân viên"/>}
      </Panel>
    </div>
  );
}
