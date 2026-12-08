import React from 'react';
import './Aboutus.css';
import 'bootstrap/dist/css/bootstrap.min.css';
import Karim from '../../images/Karim.jpeg';
import Jalis from '../../images/Jalis.jpeg';
import Zubaer from '../../images/Zubaer.jpeg';
import abir from '../../images/abir.jpeg';
import rony from '../../images/Rony.jpg';

const Aboutus = () => {
  const teamMembers = [
    {
      id: 1,
      name: "Jalis Mahamud Tarif",
      role: "Backend Developer",
      image: Jalis,
    },
    {
      id: 2,
      name: "Rashed Khan Rony",
      role: "Senior Consultant",
      image: rony,
    },
    {
      id: 3,
      name: "Zubaer Ahmed",
      role: "Frontend Developer",
      image: Zubaer,
    },
    {
      id: 5,
      name: "Md Mahabubul Alam Abir",
      role: "Full Stack Developer",
      image: abir,
    }
  ];

  return (
    <div className="aboutus-container">
      <header className="app-page-header">
        <h1>About UnSaid</h1>
        <p>Meet the team behind UnSaid.</p>
      </header>

      {/* Team Leader Section */}
      <section className="team-leader-section">
        <div className="about-section-content">
          <div className="section-header">
            <h2>Technical Leadership</h2>
            <p>Guiding our vision with expertise and innovation</p>
          </div>
          <div className="row justify-content-center">
            <div className="col-12">
              <div className="app-surface leader-card">
                <div className="leader-main">
                  <div className="leader-img-container">
                    <img src={Karim} alt="Md. Momtajul Karim" className="leader-img"/>
                    <div className="leader-badge">Team Lead</div>
                  </div>
                  <div className="leader-info">
                    <h3>Md. Momtajul Karim</h3>
                    <p className="leader-role">Chief Advisor & Tech Lead</p>
                    <p className="leader-desc">
                      Leading our technical vision with 15+ years of experience in full-stack development 
                      and system architecture. Passionate about creating scalable solutions and mentoring 
                      the next generation of developers.
                    </p>
                    <div className="leader-skills">
                      <span className="skill-tag">Architecture</span>
                      <span className="skill-tag">Leadership</span>
                      <span className="skill-tag">Innovation</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Team Members Section */}
      <section className="team-members-section">
        <div className="about-section-content">
          <div className="section-header">
            <h2>Development Team</h2>
            <p>Meet the talented individuals behind our success</p>
          </div>
          <div className="row justify-content-center">
            {teamMembers.map(member => (
              <div key={member.id} className="col-sm-6 col-lg-4 mb-3">
                <div className="app-surface team-card">
                  <div className="card-img-container">
                    <img src={member.image} alt={member.name} className="team-img"/>
                  </div>
                  <div className="card-info">
                    <h5>{member.name}</h5>
                    <p className="member-role">{member.role}</p>
                    <div className="member-cta">
                      <button className="btn-connect">Connect</button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Mission Section */}
      <section className="mission-section">
        <div className="about-section-content">
          <div className="app-surface mission-card">
            <div className="row align-items-center">
              <div className="col-12">
                <div className="mission-content">
                  <h2>Our Mission & Vision</h2>
                  <p className="mission-text">
                    We are committed to pushing the boundaries of digital innovation. Our team combines 
                    cutting-edge technology with creative problem-solving to deliver exceptional solutions 
                    that drive meaningful impact for our clients and communities.
                  </p>
                  <div className="mission-values">
                    <div className="value-item">
                      <i className="fas fa-bullseye"></i>
                      <div>
                        <h5>Excellence</h5>
                        <p>Striving for the highest quality in everything we do</p>
                      </div>
                    </div>
                    <div className="value-item">
                      <i className="fas fa-lightbulb"></i>
                      <div>
                        <h5>Innovation</h5>
                        <p>Embracing new technologies and creative approaches</p>
                      </div>
                    </div>
                    <div className="value-item">
                      <i className="fas fa-users"></i>
                      <div>
                        <h5>Collaboration</h5>
                        <p>Working together to achieve extraordinary results</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default Aboutus;