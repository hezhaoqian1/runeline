import Phaser from 'phaser';

class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#efe7d6');
  }
}

const mount = document.getElementById('app');
if (mount) {
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: mount,
    width: 1280,
    height: 720,
    backgroundColor: '#efe7d6',
    scene: [BootScene],
  });
}
