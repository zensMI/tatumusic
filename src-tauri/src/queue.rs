use std::sync::Arc;
use tokio::sync::Semaphore;

pub struct Queue {
    pub semaphore: Arc<Semaphore>,
}

impl Queue {
    pub fn new(max_concurrent: usize) -> Self {
        Self {
            semaphore: Arc::new(Semaphore::new(max_concurrent)),
        }
    }
}
