import React, { useState } from 'react';
import { createBrowserRouter, Outlet, RouterProvider } from 'react-router-dom';
import './App.css';

import AllPosts from './components/Post/AllPosts';
import NavBar from './components/NavBar/NavBar';
import CreatePost from './components/Post/CreatePost';
import AgreementModal, { ACCEPTED_RULES_KEY } from './components/Agreement/AgreementModal';
import Aboutus from './components/AboutUs/Aboutus';

function AppLayout() {
  return (
    <div className="app-shell">
      <NavBar />
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <AllPosts /> },
      { path: '/create-post', element: <CreatePost /> },
      { path: '/aboutus', element: <Aboutus /> },
    ],
  },
]);

function App() {
  const [showTerms, setShowTerms] = useState(
    () => !localStorage.getItem(ACCEPTED_RULES_KEY)
  );

  return showTerms
    ? <AgreementModal setShowTerms={setShowTerms} />
    : <RouterProvider router={router} />;
}

export default App;
