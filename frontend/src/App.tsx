import React from 'react';
import { Layout } from 'antd';
import Downloader from './components/Downloader';
import './App.css';

const { Content, Footer } = Layout;

const App: React.FC = () => {
  return (
    <Layout className="layout" style={{ minHeight: '100vh' }}>
      <Content style={{ padding: '50px 20px' }}>
        <Downloader />
      </Content>
      <Footer style={{ textAlign: 'center' }}>
        YouTube Downloader ©2025 Created with yt-dlp & Ant Design
      </Footer>
    </Layout>
  );
};

export default App;
