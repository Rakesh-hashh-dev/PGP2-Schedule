import React from 'react';
import ReactDOM from 'react-dom/client';
import '../styles.css';
import '../styles/motion-details.css';
import '../styles/premium-polish.css';
import '../styles/modal-layout.css';
import './admin-site.css';
import RootErrorBoundary from '../components/RootErrorBoundary.jsx';
import PetFinishDefs from '../components/PetFinishDefs.jsx';
import { initSentry } from '../lib/sentry.js';
import { followDeviceTheme } from './theme.js';
import AdminSite from './AdminSite.jsx';

// No service worker here: the admin always loads the newest version.
initSentry();
followDeviceTheme();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <PetFinishDefs />
      <AdminSite />
    </RootErrorBoundary>
  </React.StrictMode>
);
