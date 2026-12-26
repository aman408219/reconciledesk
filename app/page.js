import Uploader from '@/components/Uploader';
import { aiReady } from '@/lib/store';

export default function Page() {
  return <Uploader ai={aiReady()} />;
}
