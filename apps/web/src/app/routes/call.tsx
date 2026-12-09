import { useParams } from 'react-router';
import { CallDetail } from '@/features/calls/components/call-detail';

export const CallRoute = () => {
  const { id = '' } = useParams();
  return <CallDetail id={id} />;
};
