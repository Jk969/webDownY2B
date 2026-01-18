import React, { useState, useEffect, useRef } from 'react';
import { Card, Input, Button, Form, Select, Progress, message, Collapse, Typography, Image, Space, Modal, Tooltip } from 'antd';
import { DownloadOutlined, SearchOutlined, SettingOutlined, CloudDownloadOutlined } from '@ant-design/icons';
import axios from 'axios';

const { TextArea } = Input;
const { Panel } = Collapse;
const { Title, Text } = Typography;
const { Option } = Select;

const API_BASE = 'http://localhost:8000/api';

interface Format {
    format_id: string;
    ext: string;
    resolution: string;
    filesize: number;
    note: string;
    vcodec: string;
    acodec: string;
}

interface VideoInfo {
    title: string;
    thumbnail: string;
    duration: number;
    formats: Format[];
}

interface ProxySettings {
    host: string;
    port: string;
    username?: string;
    password?: string;
    enabled: boolean;
}

const Downloader: React.FC = () => {
    const [form] = Form.useForm();
    const [proxyForm] = Form.useForm();
    const [loadingInfo, setLoadingInfo] = useState(false);
    const [info, setInfo] = useState<VideoInfo | null>(null);
    const [downloading, setDownloading] = useState(false);
    const [progress, setProgress] = useState(0);
    const [statusText, setStatusText] = useState('');
    const [taskId, setTaskId] = useState<string | null>(null);
    const [completedFile, setCompletedFile] = useState<string | null>(null);
    
    // Proxy State
    const [showProxyModal, setShowProxyModal] = useState(false);
    const [proxySettings, setProxySettings] = useState<ProxySettings>({
        host: '',
        port: '',
        enabled: false
    });

    // Load proxy settings from localStorage
    useEffect(() => {
        const savedProxy = localStorage.getItem('ytdown_proxy');
        if (savedProxy) {
            try {
                const parsed = JSON.parse(savedProxy);
                setProxySettings(parsed);
                proxyForm.setFieldsValue(parsed);
            } catch (e) {
                console.error("Failed to parse saved proxy settings", e);
            }
        }
    }, []);

    // Helper to get proxy URL string
    const getProxyUrl = () => {
        if (!proxySettings.enabled || !proxySettings.host || !proxySettings.port) return undefined;
        let url = 'http://';
        if (proxySettings.username && proxySettings.password) {
            url += `${proxySettings.username}:${proxySettings.password}@`;
        }
        url += `${proxySettings.host}:${proxySettings.port}`;
        return url;
    };

    const handleSaveProxy = (values: any) => {
        const newSettings = { ...values, enabled: true };
        setProxySettings(newSettings);
        localStorage.setItem('ytdown_proxy', JSON.stringify(newSettings));
        setShowProxyModal(false);
        message.success('代理配置已保存');
    };

    const handleClearProxy = () => {
        const emptySettings = { host: '', port: '', username: '', password: '', enabled: false };
        setProxySettings(emptySettings);
        proxyForm.resetFields();
        localStorage.removeItem('ytdown_proxy');
        setShowProxyModal(false);
        message.info('代理配置已清除');
    };

    const handleFormChange = (changedValues: any) => {
        if ('cookies' in changedValues) {
            localStorage.setItem('ytdown_cookies', changedValues.cookies);
        }
    };

    // Load cookies on mount
    useEffect(() => {
        const savedCookies = localStorage.getItem('ytdown_cookies');
        if (savedCookies) {
            form.setFieldsValue({ cookies: savedCookies });
        }
    }, []);

    // Polling ref
    const pollInterval = useRef<any>(null);

    const fetchInfo = async (values: any) => {
        setLoadingInfo(true);
        setInfo(null);
        setCompletedFile(null);
        try {
            const res = await axios.post(`${API_BASE}/info`, {
                url: values.url,
                cookies: values.cookies,
                proxy_url: getProxyUrl()
            });
            setInfo(res.data);
            message.success('获取视频信息成功');
        } catch (err: any) {
            message.error('获取信息失败: ' + (err.response?.data?.detail || err.message));
        } finally {
            setLoadingInfo(false);
        }
    };

    const startDownload = async (values: any) => {
        if (!info) return;
        setDownloading(true);
        setProgress(0);
        setCompletedFile(null);
        setStatusText('Starting...');
        
        try {
            const res = await axios.post(`${API_BASE}/download`, {
                url: values.url,
                format_id: values.format || 'bestvideo+bestaudio/best',
                cookies: values.cookies,
                proxy_url: getProxyUrl()
            });
            setTaskId(res.data.task_id);
        } catch (err: any) {
            setDownloading(false);
            message.error('启动下载失败: ' + (err.response?.data?.detail || err.message));
        }
    };

    useEffect(() => {
        if (taskId) {
            pollInterval.current = setInterval(async () => {
                try {
                    const res = await axios.get(`${API_BASE}/progress/${taskId}`);
                    const data = res.data;
                    
                    if (data.status === 'downloading') {
                        setProgress(data.progress);
                        setStatusText(`下载中: ${data.speed} - ETA: ${data.eta}`);
                    } else if (data.status === 'processing') {
                        setProgress(100);
                        setStatusText('处理中 (合并音视频)...');
                    } else if (data.status === 'completed') {
                        setDownloading(false);
                        setProgress(100);
                        setStatusText(`完成! 文件名: ${data.result_filename}`);
                        setCompletedFile(data.result_filename);
                        message.success('服务端下载完成!');
                        setTaskId(null);
                        clearInterval(pollInterval.current);
                    } else if (data.status === 'error') {
                        setDownloading(false);
                        setStatusText(`错误: ${data.error}`);
                        message.error('下载出错');
                        setTaskId(null);
                        clearInterval(pollInterval.current);
                    }
                } catch (e) {
                    console.error(e);
                }
            }, 1000);
        }
        
        return () => {
            if (pollInterval.current) clearInterval(pollInterval.current);
        };
    }, [taskId]);

    const downloadToLocal = () => {
        if (completedFile) {
            window.open(`${API_BASE}/files/${encodeURIComponent(completedFile)}`, '_blank');
        }
    };

    return (
        <div style={{ maxWidth: 800, margin: '0 auto', padding: 20 }}>
            <Card 
                title={<Title level={3} style={{ margin: 0 }}>🎥 YouTube 完美下载器</Title>}
                extra={
                    <Tooltip title="代理设置">
                        <Button 
                            icon={<SettingOutlined />} 
                            type={proxySettings.enabled ? "primary" : "default"}
                            onClick={() => setShowProxyModal(true)}
                        >
                            {proxySettings.enabled ? "已启用代理" : "代理设置"}
                        </Button>
                    </Tooltip>
                }
            >
                <Form
                    form={form}
                    layout="vertical"
                    onFinish={info ? startDownload : fetchInfo}
                    onValuesChange={handleFormChange}
                    initialValues={{ format: 'bestvideo+bestaudio/best' }}
                >
                    <Form.Item
                        name="url"
                        label="视频链接"
                        rules={[{ required: true, message: '请输入视频链接' }]}
                    >
                        <Input 
                            prefix={<DownloadOutlined />} 
                            placeholder="https://www.youtube.com/watch?v=..." 
                            disabled={downloading}
                        />
                    </Form.Item>

                    <Collapse ghost>
                        <Panel header="🍪 Cookie 配置 (可选 - 用于会员/年龄限制视频)" key="1">
                            <Form.Item name="cookies" help="请粘贴 Netscape 格式的 Cookie 内容">
                                <TextArea rows={4} placeholder="# Netscape HTTP Cookie File..." />
                            </Form.Item>
                        </Panel>
                    </Collapse>

                    <div style={{ marginTop: 16 }}>
                        {!info ? (
                            <Button 
                                type="primary" 
                                htmlType="submit" 
                                icon={<SearchOutlined />} 
                                loading={loadingInfo}
                                block
                            >
                                获取视频信息
                            </Button>
                        ) : (
                            <Card type="inner" title="视频信息" style={{ marginTop: 16 }}>
                                <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
                                    <Image width={200} src={info.thumbnail} />
                                    <div>
                                        <Title level={4}>{info.title}</Title>
                                        <Text>时长: {Math.floor(info.duration / 60)}分{info.duration % 60}秒</Text>
                                    </div>
                                </div>

                                <Form.Item name="format" label="选择格式">
                                    <Select>
                                        <Option value="bestvideo+bestaudio/best">🔥 最佳质量 (自动合并)</Option>
                                        <Option value="bestaudio/best">🎵 仅音频 (最佳)</Option>
                                        {info.formats
                                            .filter(f => f.vcodec !== 'none' && f.resolution)
                                            .reverse() // usually best is last
                                            .slice(0, 10) // limit to avoid huge list
                                            .map(f => (
                                                <Option key={f.format_id} value={`${f.format_id}+bestaudio/best`}>
                                                    🎥 {f.resolution} - {f.ext} ({f.note}) + 🔊 音频
                                                </Option>
                                            ))
                                        }
                                    </Select>
                                </Form.Item>

                                <Space>
                                    <Button 
                                        type="primary" 
                                        htmlType="submit" 
                                        icon={<DownloadOutlined />}
                                        loading={downloading}
                                        size="large"
                                    >
                                        {downloading ? '下载中...' : '开始下载'}
                                    </Button>
                                    <Button onClick={() => { setInfo(null); setCompletedFile(null); setStatusText(''); setProgress(0); }} disabled={downloading}>
                                        重置 / 查询新视频
                                    </Button>
                                </Space>
                            </Card>
                        )}
                    </div>
                </Form>

                {(downloading || progress > 0 || completedFile) && (
                    <div style={{ marginTop: 24 }}>
                        <Text strong>{statusText}</Text>
                        <Progress percent={Math.round(progress)} status={statusText.includes('错误') ? 'exception' : 'active'} />
                        
                        {completedFile && (
                            <div style={{ marginTop: 16, textAlign: 'center' }}>
                                <Button 
                                    type="primary" 
                                    shape="round" 
                                    icon={<CloudDownloadOutlined />} 
                                    size="large"
                                    onClick={downloadToLocal}
                                    style={{ backgroundColor: '#52c41a', borderColor: '#52c41a' }}
                                >
                                    保存到本地 ({completedFile})
                                </Button>
                            </div>
                        )}
                    </div>
                )}
            </Card>

            <Modal
                title="代理服务器配置"
                open={showProxyModal}
                onCancel={() => setShowProxyModal(false)}
                footer={null}
            >
                <Form
                    form={proxyForm}
                    layout="vertical"
                    onFinish={handleSaveProxy}
                >
                    <Form.Item
                        name="host"
                        label="代理服务器 IP"
                        rules={[{ required: true, message: '请输入 IP 地址' }]}
                    >
                        <Input placeholder="127.0.0.1" />
                    </Form.Item>
                    <Form.Item
                        name="port"
                        label="端口"
                        rules={[{ required: true, message: '请输入端口号' }]}
                    >
                        <Input placeholder="7890" />
                    </Form.Item>
                    <Form.Item name="username" label="用户名 (可选)">
                        <Input placeholder="Username" />
                    </Form.Item>
                    <Form.Item name="password" label="密码 (可选)">
                        <Input.Password placeholder="Password" />
                    </Form.Item>
                    <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
                        <Button onClick={handleClearProxy} danger>
                            清除配置
                        </Button>
                        <Button onClick={() => setShowProxyModal(false)}>
                            取消
                        </Button>
                        <Button type="primary" htmlType="submit">
                            保存并启用
                        </Button>
                    </Space>
                </Form>
            </Modal>
        </div>
    );
};

export default Downloader;
