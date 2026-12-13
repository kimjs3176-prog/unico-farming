// 제목 화면은 입장 전 3D 게임 로직을 받지 않음. SW는 입장용 청크도 오프라인에 보관한다.
import './game/crash.js'; // 제목 화면 의존성에서 받은 오류도 먼저 기록
import { boot } from './boot.js';

boot(() => import('./main.js'));
