const path = require('path');

module.exports = {
    module: {
        rules: [
            {
                enforce: 'pre',
                test: /[\\/](@universal-robots[\\/]ui-angular-components|@ng-select[\\/]ng-select)[\\/]fesm2022[\\/].*\.mjs$/,
                use: [path.resolve(__dirname, 'vendor-pxtorem-loader.js')],
            },
        ],
    },
};
