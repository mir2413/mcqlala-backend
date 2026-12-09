const { TestEnvironment } = require('jest-environment-node');

// Load the driver outside Jest's VM so MongoDB receives native BSON metadata.
module.exports = class LocalMongoEnvironment extends TestEnvironment {
    async setup() {
        await super.setup();
        if (process.env.MCQLALA_TEST_MONGO_URI) this.global.nativeMongoose = require('mongoose');
    }
};
