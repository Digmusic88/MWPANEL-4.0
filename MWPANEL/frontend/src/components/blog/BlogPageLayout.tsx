import React from 'react';
import { Button } from 'antd';
import { Link } from 'react-router-dom';
import DashboardLayout from '../layout/DashboardLayout';
import { useAuthStore } from '../../store/authStore';

interface BlogPageLayoutProps {
  children: React.ReactNode;
}

/** Uses the application shell for members and a request-free public shell for guests. */
const BlogPageLayout: React.FC<BlogPageLayoutProps> = ({ children }) => {
  const { isAuthenticated, user } = useAuthStore();

  if (isAuthenticated && user) {
    return <DashboardLayout>{children}</DashboardLayout>;
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f6faf7' }}>
      <header
        style={{
          height: 68,
          padding: '0 clamp(16px, 5vw, 64px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          background: '#fff',
          borderBottom: '1px solid #dce9e0',
        }}
      >
        <Link
          to="/blog"
          aria-label="Ir al inicio del blog de Mundo World"
          style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#274c3a' }}
        >
          <img src="/logo.svg" alt="" style={{ width: 34, height: 34 }} />
          <span style={{ fontSize: 17, fontWeight: 650 }}>Mundo World · Blog</span>
        </Link>
        <Button href="/login" type="primary">Acceder al panel</Button>
      </header>
      <main>{children}</main>
    </div>
  );
};

export default BlogPageLayout;
