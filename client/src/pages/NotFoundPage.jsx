import { Link } from 'react-router';
import EmptyState from '../components/EmptyState.jsx';

export default function NotFoundPage() {
  return (
    <div className="container main">
      <EmptyState
        title="Page not found"
        action={
          <Link to="/" className="btn btn-primary">
            Go to dashboard
          </Link>
        }
      >
        The page you are looking for does not exist.
      </EmptyState>
    </div>
  );
}
