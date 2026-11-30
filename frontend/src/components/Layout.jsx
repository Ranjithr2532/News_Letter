import React, { useState, useRef, useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { useTheme } from '../context/ThemeContext';
import NotificationBell from './NotificationBell';
import {
  IconCalendar,
  IconSettings,
  IconLogout,
  IconChevronDown,
  IconMail,
  IconBriefcase,
  IconBuilding,
  IconUsersGroup,
  IconShield,
  IconBook,
  IconSun,
  IconMoon,
} from '@tabler/icons-react';

const Layout = () => {
  const { user, logout, switchActiveRole } = useUser();
  const { isDarkMode, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const handleOpenManual = () => {
    const roleStr = (user?.activeRole || user?.role || '').toLowerCase().trim();
    let manualFile = 'User_Manual.pdf';
    if (roleStr.includes('edit')) {
      manualFile = 'Editor_Manual.pdf';
    } else if (roleStr.includes('ch') || roleStr.includes('centre head') || roleStr.includes('center head')) {
      manualFile = 'Centre_Head_Manual.pdf';
    } else if (roleStr.includes('gh') || roleStr.includes('group head')) {
      manualFile = 'Group_Head_Manual.pdf';
    }
    const baseUrl = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    const manualUrl = baseUrl + '/' + manualFile;
    window.open(manualUrl, '_blank', 'noopener,noreferrer');
  };

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!user) return null;

  const currentRole = (user.activeRole || user.role || '').toLowerCase().trim();
  const isEditor = currentRole === 'edit' || currentRole === 'editor';
  const isAdmin = currentRole === 'admin';
  const isChUser = currentRole === 'ch';
  const isGhUser = currentRole === 'gh';

  // Compute initials (e.g., "VITHUN S N" -> "VN" or "VS")
  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const formatRole = (role) => {
    if (!role) return 'Scientist';
    const lower = role.toLowerCase().trim();
    if (lower === 'edit' || lower === 'editor') return 'Editor / Compilation Lead';
    if (lower === 'admin') return 'Administration Staff';
    if (lower === 'ch') return 'Centre Head (CH)';
    if (lower === 'gh') return 'Group Head (GH)';
    if (lower === 'scientist') return 'Scientist';
    if (lower === 'technical staff') return 'Technical Staff';
    return role.charAt(0).toUpperCase() + role.slice(1);
  };

  const isUserTech = currentRole === 'technical staff';
  const isUserSci = currentRole === 'scientist';

  return (
    <div className="app-layout-topbar">
      {/* Top Navigation Bar */}
      <header className="app-topbar">
        <div className="topbar-left">
          {/* Brand Logo & Title */}
          <div
            className="topbar-brand"
            onClick={() => navigate('/periods')}
            title="The Science of Making"
            role="button"
            tabIndex={0}
          >
            <div className="brand-logo-card">
              <img
                src="/cmti.png"
                alt="CMTI"
                className="brand-logo-img"
              />
            </div>
            <div className="brand-text">
              <span className="brand-title">
                The Science of <span className="brand-highlight">Making</span>
              </span>
              <span className="brand-subtitle">CMTI Publication Portal</span>
            </div>
          </div>

          <div className="topbar-divider" />

          {/* Navigation Links */}
          <nav className="topbar-nav">
            <NavLink
              to="/periods"
              className={({ isActive }) =>
                `topbar-link ${isActive ? 'active' : ''}`
              }
            >
              <IconCalendar size={18} />
              <span>Newsletters</span>
            </NavLink>

            {/* Role-Specific User Manual Button */}
            <button
              type="button"
              onClick={handleOpenManual}
              className="topbar-link topbar-manual-btn"
              title={`Open ${formatRole(user?.activeRole || user?.role)} Manual (PDF)`}
              aria-label="Open User Manual"
            >
              <IconBook size={18} />
              <span>Manual</span>
            </button>
          </nav>
        </div>

        <div className="topbar-right">
          {/* Bright / Dark Mode Toggle Button */}
          <button
            type="button"
            className="theme-mode-toggle-btn"
            onClick={toggleTheme}
            title={isDarkMode ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
            aria-label={isDarkMode ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
          >
            {isDarkMode ? (
              <>
                <IconSun size={17} className="theme-toggle-icon sun" />
                <span className="theme-toggle-label">Bright</span>
              </>
            ) : (
              <>
                <IconMoon size={17} className="theme-toggle-icon moon" />
                <span className="theme-toggle-label">Dark</span>
              </>
            )}
          </button>

          {/* Notification Bell (for GH and Scientists, not Admin, CH, or Editor) */}
          {!isAdmin && !isChUser && !isEditor && <NotificationBell />}

          {/* Profile Avatar Button with Hover/Click Popover */}
          <div
            className="profile-menu-container"
            ref={profileRef}
          >
            <button
              type="button"
              className={`profile-avatar-btn ${profileOpen ? 'active' : ''}`}
              onClick={() => setProfileOpen((prev) => !prev)}
              aria-label="User Profile"
              title={user.name}
            >
              <div className="avatar-circle">
                {getInitials(user.name)}
              </div>
              <div className="profile-btn-info">
                <span className="profile-btn-name">{user.name}</span>
                <span className="profile-btn-role">
                  {formatRole(user.activeRole || user.role)}
                </span>
              </div>
              <IconChevronDown
                size={14}
                className={`chevron-icon ${profileOpen ? 'rotated' : ''}`}
              />
            </button>

            {/* Hover/Click Popover Details Card */}
            {profileOpen && (
              <div className="profile-dropdown-card">
                <div className="profile-card-header">
                  <div className="profile-card-avatar">
                    {getInitials(user.name)}
                  </div>
                  <div className="profile-card-user">
                    <h4 className="profile-card-name">{user.name}</h4>
                    {user.email && (
                      <p className="profile-card-email">
                        <IconMail size={13} />
                        <span>{user.email}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="profile-card-body">
                  {(user.activeRole || user.role) && (
                    <div className="profile-detail-row">
                      <span className="detail-label">
                        <IconShield size={14} />
                        <span>Role:</span>
                      </span>
                      <span
                        className={`detail-value role-badge ${isEditor
                            ? 'role-editor'
                            : isAdmin
                              ? 'role-admin'
                              : isChUser
                                ? 'role-ch'
                                : isGhUser
                                  ? 'role-gh'
                                  : isUserTech
                                    ? 'role-tech'
                                    : isUserSci
                                      ? 'role-scientist'
                                      : ''
                          }`}
                      >
                        {formatRole(user.activeRole || user.role)}
                      </span>
                    </div>
                  )}

                  {user.isDualRole && (
                    <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                      <span style={{ display: 'block', fontSize: '0.72rem', color: '#64748b', fontWeight: '700', textTransform: 'uppercase', marginBottom: '6px' }}>
                        Active Role View
                      </span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => switchActiveRole('CH')}
                          style={{
                            flex: 1,
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: (user.activeRole || '').toUpperCase() === 'CH' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                            backgroundColor: (user.activeRole || '').toUpperCase() === 'CH' ? '#eff6ff' : '#ffffff',
                            color: (user.activeRole || '').toUpperCase() === 'CH' ? '#1e40af' : '#475569',
                            fontWeight: '700',
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          CH View
                        </button>
                        <button
                          type="button"
                          onClick={() => switchActiveRole('GH')}
                          style={{
                            flex: 1,
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: (user.activeRole || '').toUpperCase() === 'GH' ? '2px solid #10b981' : '1px solid #cbd5e1',
                            backgroundColor: (user.activeRole || '').toUpperCase() === 'GH' ? '#f0fdf4' : '#ffffff',
                            color: (user.activeRole || '').toUpperCase() === 'GH' ? '#065f46' : '#475569',
                            fontWeight: '700',
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          GH View
                        </button>
                      </div>
                    </div>
                  )}

                  {user.designation && (
                    <div className="profile-detail-row">
                      <span className="detail-label">
                        <IconBriefcase size={14} />
                        <span>Designation:</span>
                      </span>
                      <span className="detail-value">{user.designation}</span>
                    </div>
                  )}

                  {user.center && (
                    <div className="profile-detail-row">
                      <span className="detail-label">
                        <IconBuilding size={14} />
                        <span>Center:</span>
                      </span>
                      <span className="detail-value">{user.center}</span>
                    </div>
                  )}

                  {(user.group || user.group_name) && (
                    <div className="profile-detail-row">
                      <span className="detail-label">
                        <IconUsersGroup size={14} />
                        <span>Group:</span>
                      </span>
                      <span className="detail-value group-tag">
                        {user.group || user.group_name}
                      </span>
                    </div>
                  )}
                </div>

                <div className="profile-card-footer">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      handleOpenManual();
                    }}
                    className="profile-manual-btn"
                    title={`Open ${formatRole(user?.activeRole || user?.role)} Manual (PDF)`}
                  >
                    <IconBook size={15} />
                    <span>User Manual</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="profile-logout-btn"
                  >
                    <IconLogout size={15} />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Settings / Configuration Icon Button */}
          {(isAdmin || isEditor || isGhUser) && (
            <NavLink
              to="/customize"
              className={({ isActive }) =>
                `topbar-admin-btn ${isActive ? 'active' : ''}`
              }
              title={
                isAdmin
                  ? 'System Administration'
                  : isEditor
                  ? 'Category Stages & Configuration'
                  : 'Settings & Team Management'
              }
              aria-label="Settings"
            >
              <IconSettings size={18} />
            </NavLink>
          )}

          <div className="topbar-divider-small" />

          {/* Logout button directly in navbar */}
          <button
            onClick={handleLogout}
            className="topbar-logout-btn"
            title="Sign out"
            aria-label="Logout"
          >
            <IconLogout size={18} />
          </button>
        </div>
      </header>

      {/* Main Page Content */}
      <main className="app-content-area">
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;

