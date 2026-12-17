// アプリを開いたら、すぐ探せるように DQM4 じてんを出す（間に入口の画面を挟まない）。
// 過去作（ジョーカー〜DQM3）の配合ツールは /classic にまとめてある。
import { redirect } from 'next/navigation';

export default function Home() {
  redirect('/dqm4');
}
