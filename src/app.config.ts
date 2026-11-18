export default defineAppConfig({
  pages: [
    'pages/index/index',
    'pages/grade/index',
    'pages/records/index',
    'pages/mine/index',
    'pages/submission-detail/index',
    'pages/exams/index',
    'pages/exam-detail/index',
    'pages/create-exam/index',
    'pages/sheets/index',
    'pages/settings/index'
  ],
  window: {
    backgroundTextStyle: 'light',
    navigationBarBackgroundColor: '#165dff',
    navigationBarTitleText: '英语智评',
    navigationBarTextStyle: 'white'
  },
  tabBar: {
    color: '#999999',
    selectedColor: '#165dff',
    backgroundColor: '#ffffff',
    borderStyle: 'black',
    list: [
      {
        pagePath: 'pages/index/index',
        text: '工作台',
        iconPath: 'assets/tabbar/home.svg',
        selectedIconPath: 'assets/tabbar/home-selected.svg'
      },
      {
        pagePath: 'pages/grade/index',
        text: '批改',
        iconPath: 'assets/tabbar/grade.svg',
        selectedIconPath: 'assets/tabbar/grade-selected.svg'
      },
      {
        pagePath: 'pages/records/index',
        text: '记录',
        iconPath: 'assets/tabbar/records.svg',
        selectedIconPath: 'assets/tabbar/records-selected.svg'
      },
      {
        pagePath: 'pages/mine/index',
        text: '我的',
        iconPath: 'assets/tabbar/mine.svg',
        selectedIconPath: 'assets/tabbar/mine-selected.svg'
      }
    ]
  }
})
