import './globals.css';
import { AuthProvider } from '../components/Auth';

export const metadata = {
  title: 'ScanNode',
  description: 'Event passes and check-in',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><AuthProvider>{children}</AuthProvider></body>
    </html>
  );
}
