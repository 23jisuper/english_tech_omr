import React, { useEffect } from 'react';
import { useDidShow, useDidHide } from '@tarojs/taro';
import Taro from '@tarojs/taro';
// 全局样式
import './app.scss';

function App(props) {
  // 微信小程序端初始化云开发（部署后回填真实环境 ID）
  useEffect(() => {
    if (process.env.TARO_ENV === 'weapp' && Taro.cloud) {
      Taro.cloud.init({ env: '', traceUser: true });
      console.log('[App] cloud init done');
    }
  }, []);

  // 对应 onShow
  useDidShow(() => {});

  // 对应 onHide
  useDidHide(() => {});

  return props.children;
}

export default App;
