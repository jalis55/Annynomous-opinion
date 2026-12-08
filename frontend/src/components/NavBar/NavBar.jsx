import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import './Navbar.css';
import logo from '../../images/logo.webp';

export default function NavBar() {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link to="/" className="site-brand">
          <img src={logo} alt="" />
          UnSaid
        </Link>
        <nav className="site-nav" aria-label="Main navigation">
          <NavLink to="/" end>Public Wall</NavLink>
          <NavLink to="/aboutus">About</NavLink>
          <NavLink to="/create-post" className="app-primary">
            <span aria-hidden="true">+</span> New opinion
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
