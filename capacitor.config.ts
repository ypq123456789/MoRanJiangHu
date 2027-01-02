import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
    appId: 'com.moranjianghu.game',
    appName: '墨色江湖',
    webDir: 'dist',
    server: {
        androidScheme: 'https',
        cleartext: true,
        allowNavigation: ['https://msjh.loc.cc/*', 'https://msjh.bacon.de5.net/*', 'https://msjh.bacon159.pp.ua/*']
    },
    android: {
        backgroundColor: '#000000',
        allowMixedContent: true
    },
    plugins: {
        CapacitorHttp: {
            enabled: true
        }
    }
};

export default config;
